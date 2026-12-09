/**
 * Combat HUD (docs/ACTION-RPG.md §10), field-book look with high-contrast rules:
 *  - dock 'vitals' 10: Lebenskraft (red-orange with a notch pattern) and Atem (pale blue, plain) —
 *    never red vs green alone; a pale "ghost" shows the damage just taken;
 *  - dock 'vitals' 20: Bannlicht charges (flame pips that refill);
 *  - dock 'vitals' 25: the abilities (combat variety pass) — a slot per unlocked ability with its
 *    glyph, its key and a conic cooldown ring that fills; dimmed while out of breath;
 *  - dock 'boss': the boss bar (name, phase marks, phase line, the weak point);
 *  - layer 'combat': telegraph captions, floating damage numbers ("Schadenszahlen"), HP pips over
 *    enemies with a "gebannt" tag, screen-edge arrows for off-screen attackers
 *    (settings.soundIndicators), the frost vignette when hit (≤ 25 % with reduced flash).
 */
import { Vector3, type PerspectiveCamera } from 'three';

const CSS = `
.kqc-vitals { display: flex; flex-direction: column; gap: 5px; padding: 7px 10px 8px; border-radius: 3px;
  background: linear-gradient(180deg, rgba(20,16,11,0.72), rgba(20,16,11,0.55)); box-shadow: 0 1px 3px rgba(0,0,0,0.5);
  transition: opacity 0.6s; font-family: var(--serif); color: #efe4cb; }
.kqc-vitals.calm { opacity: 0.55; }
/* the vitals dock is 168 px wide (progression.css): label + number on one line, the bar full width below */
.kqc-row { display: grid; grid-template-columns: 1fr auto; grid-template-areas: 'lbl num' 'bar bar'; align-items: end; column-gap: 6px; row-gap: 2px; }
.kqc-row .lbl { grid-area: lbl; }
.kqc-row .num { grid-area: num; }
.kqc-row .kqc-track { grid-area: bar; }
.kqc-row .lbl { font-family: var(--sc); font-size: 12.5px; letter-spacing: 0.04em; color: #e6d8b8; text-shadow: 0 1px 1px #000; }
.kqc-row .num { font-family: var(--serif); font-size: 13px; text-align: right; color: #f3e9d3; text-shadow: 0 1px 1px #000; }
.kqc-track { position: relative; height: 11px; border: 1px solid rgba(233,220,192,0.55); background: rgba(8,6,4,0.75); overflow: hidden; border-radius: 1px; }
.kqc-track .fill, .kqc-track .ghost { position: absolute; left: 0; top: 0; bottom: 0; width: 100%; transform-origin: left center; }
.kqc-track .ghost { background: rgba(255,236,200,0.75); transition: transform 0.5s ease-in 0.35s; }
.kqc-hp .fill { background:
  repeating-linear-gradient(90deg, transparent 0 9.2%, rgba(20,8,2,0.85) 9.2% 10%),
  linear-gradient(180deg, #f08a3c, #c9461c 60%, #8f2c10); }
.kqc-hp.low .fill { animation: kqc-pulse 0.9s ease-in-out infinite; }
.kqc-st .fill { background: linear-gradient(180deg, #d9ecf7, #9cc5de 60%, #6f9fbd); }
.kqc-st.out .kqc-track { border-color: #e9c48c; }
.kqc-st.out .fill { background: repeating-linear-gradient(135deg, #9cc5de 0 4px, #4d6a7d 4px 8px); }
.kqc-st.denied .kqc-track { border-color: #ffd9a0; box-shadow: 0 0 0 1px #ffd9a0; }
@keyframes kqc-pulse { 0%,100% { filter: brightness(1); } 50% { filter: brightness(1.45); } }
html[data-kq-reduced-motion] .kqc-hp.low .fill, html[data-kq-reduced-flash] .kqc-hp.low .fill { animation: none; }
html[data-kq-reduced-motion] .kqc-track .ghost { transition: none; }
.kqc-bann { display: flex; align-items: center; gap: 7px; padding: 5px 10px; border-radius: 3px;
  background: linear-gradient(180deg, rgba(20,16,11,0.7), rgba(20,16,11,0.5)); transition: opacity 0.6s; }
.kqc-bann.calm { opacity: 0.55; }
.kqc-bann .lbl { font-family: var(--sc); font-size: 12.5px; letter-spacing: 0.04em; color: #e6d8b8; text-shadow: 0 1px 1px #000; }
.kqc-pip { position: relative; width: 14px; height: 18px; border: 1.5px solid #e9c77a; border-radius: 50% 50% 46% 46% / 62% 62% 38% 38%;
  background: rgba(10,7,4,0.8); overflow: hidden; }
.kqc-pip i { position: absolute; left: 0; right: 0; bottom: 0; background: linear-gradient(0deg, #ff9a3a, #ffe2a0); }
.kqc-pip.full { box-shadow: 0 0 6px rgba(255,190,90,0.55); }
.kqc-bann .key { margin-left: auto; font-family: var(--serif); font-size: 11px; line-height: 1.1; text-align: right; color: #d6c7a6; }
.kqc-boss { width: 100%; text-align: center; padding: 6px 12px 7px; border-radius: 3px;
  background: linear-gradient(180deg, rgba(14,10,7,0.82), rgba(14,10,7,0.6)); box-shadow: 0 1px 4px rgba(0,0,0,0.6); }
.kqc-boss .name { font-family: var(--sc); font-size: 19px; color: #f1e3c2; letter-spacing: 0.06em; text-shadow: 0 1px 2px #000; }
.kqc-boss .kqc-track { height: 13px; margin: 4px 0 3px; border-color: rgba(233,200,140,0.75); }
.kqc-boss .fill { background:
  repeating-linear-gradient(90deg, transparent 0 4.8%, rgba(30,10,2,0.6) 4.8% 5%),
  linear-gradient(180deg, #e8a050, #b9481c 60%, #7d260c); }
.kqc-boss .mark { position: absolute; top: -2px; bottom: -2px; width: 2px; background: #f6e6c0; box-shadow: 0 0 0 1px rgba(0,0,0,0.7); }
.kqc-boss .sub { font-family: var(--hand); font-size: 18px; color: #e9d7ad; text-shadow: 0 1px 2px #000; min-height: 20px; }
.kqc-boss.weak .sub { color: #ffe08a; }
.kqc-skills { display: flex; gap: 6px; padding: 5px 8px; border-radius: 3px; justify-content: flex-start;
  background: linear-gradient(180deg, rgba(20,16,11,0.7), rgba(20,16,11,0.5)); transition: opacity 0.6s; }
.kqc-skills.calm { opacity: 0.6; }
.kqc-skill { position: relative; width: 40px; height: 40px; border-radius: 50%; display: grid; place-items: center;
  background: conic-gradient(rgba(233,199,122,0.95) calc(var(--f, 1) * 360deg), rgba(40,32,22,0.9) 0); }
.kqc-skill::before { content: ''; position: absolute; inset: 3px; border-radius: 50%; background: radial-gradient(circle at 50% 40%, #3a2c1c, #140e08); }
.kqc-skill svg { position: relative; width: 22px; height: 22px; stroke: #6f6250; fill: none; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.kqc-skill.ready svg { stroke: #ffe2a0; filter: drop-shadow(0 0 3px rgba(255,190,90,0.7)); }
.kqc-skill.ready { box-shadow: 0 0 6px rgba(255,190,90,0.45); }
.kqc-skill.tired svg { stroke: #9cc5de; }
.kqc-skill.flash { animation: kqc-skill-ready 0.5s ease-out 1; }
.kqc-skill .k { position: absolute; right: -4px; bottom: -4px; min-width: 15px; padding: 0 3px; font-family: var(--serif); font-size: 11px; line-height: 15px;
  text-align: center; color: #1a1008; background: #e9d7ad; border-radius: 2px; box-shadow: 0 1px 2px #000; }
.kqc-skill .cd { position: absolute; font-family: var(--serif); font-size: 13px; color: #f3e9d3; text-shadow: 0 1px 2px #000; }
@keyframes kqc-skill-ready { 0% { transform: scale(1.25); } 100% { transform: scale(1); } }
html[data-kq-reduced-motion] .kqc-skill.flash { animation: none; }
html[data-kq-contrast] .kqc-skills { background: #0d0a07; opacity: 1; border: 1px solid #f3e6c8; }
.kqc-dazzle { position: absolute; inset: 0; opacity: 0; background: radial-gradient(ellipse at center, rgba(235,242,255,0.75) 0%, rgba(210,225,245,0.3) 40%, rgba(200,220,240,0) 75%); }
.kqc-dazzle span { display: none; }
.kqc-dazzle.steady { inset: calc(50% + 26px) auto auto 50%; transform: translateX(-50%);
  padding: 3px 8px; border: 1px solid #bbd4ef; border-radius: 3px; background: #1b2634; color: #e7f1ff; font: 13px var(--serif); }
.kqc-dazzle.steady span { display: inline; }
.kqc-pips .tag.guard { color: #f3dca6; border-color: rgba(233,199,122,0.8); background: rgba(28,20,8,0.85); }
.kqc-pips .tag.veil { color: #d8efff; border-color: rgba(190,225,250,0.9); }
.kqc-pips .tag.mirror { color: #ffffff; border-color: #ffffff; background: rgba(30,40,55,0.85); }
.kqc-pips .tag.caller { color: #ffc89a; border-color: rgba(255,160,90,0.85); background: rgba(30,12,4,0.85); }
.kqc-pips .tag.crust { color: #e6dccb; border-color: rgba(214,202,180,0.8); background: rgba(24,22,18,0.85); }
.kqc-pips .tag.cracked { color: #20160a; border-color: #fff0c2; background: #ffd66e; font-weight: 700; }
.kqc-pips .tag.bare { color: #fff1e2; border-color: #ff9a4a; background: rgba(120,40,6,0.9); }
.kqc-pips .tag.reform { color: #e4f0ff; border-color: rgba(200,220,255,0.75); border-style: dashed; background: rgba(14,20,34,0.85); }
.kqc-layer { position: fixed; inset: 0; pointer-events: none; overflow: hidden; }
.kqc-vignette { position: absolute; inset: -2%; opacity: 0; will-change: opacity;
  background: radial-gradient(ellipse at center, rgba(0,0,0,0) 52%, rgba(190,215,235,0.35) 80%, rgba(225,238,250,0.75) 100%); }
.kqc-low { position: absolute; inset: -2%; opacity: 0;
  background: radial-gradient(ellipse at center, rgba(0,0,0,0) 55%, rgba(60,14,4,0.55) 85%, rgba(20,4,0,0.85) 100%); }
.kqc-tell { position: absolute; left: 50%; bottom: 212px; transform: translateX(-50%); display: flex; flex-direction: column; align-items: center; gap: 3px; }
.kqc-tell span { font-family: var(--serif); font-size: calc(19px * var(--sub-scale, 1)); color: #fff2d6; padding: 2px 12px; border-radius: 2px;
  background: rgba(22,12,6,0.78); border-left: 3px solid #f0a040; text-shadow: 0 1px 1px #000; opacity: 1; transition: opacity 0.3s; white-space: nowrap; }
.kqc-tell span.boss { border-left-color: #ffd36a; font-size: calc(21px * var(--sub-scale, 1)); }
.kqc-tell span.info { border-left-color: #a9d2ee; }
.kqc-tell span.gone { opacity: 0; }
.kqc-num { position: absolute; font-family: var(--hand); font-size: clamp(16px, 3.2vh, 25px); font-weight: 700; color: #fff0d0; transform: translate(-50%, -50%);
  text-shadow: 0 0 3px #000, 0 1px 2px #000, 0 0 8px rgba(0,0,0,0.6); white-space: nowrap; }
/* round 6: sizes are capped (a merged heavy blow was 38 px — it hid the target); they sit beside the body */
.kqc-num.heavy { font-size: clamp(18px, 3.8vh, 29px); color: #ffd27a; }
.kqc-num.weak { color: #ffe58a; }
.kqc-num.armored { color: #c9c2b4; font-size: clamp(15px, 2.8vh, 20px); }
.kqc-num.weak::after { content: " ◆"; }
.kqc-num.player { color: #ffb08a; font-size: clamp(16px, 3.2vh, 24px); }
.kqc-num.heal { color: #cfe9ff; font-size: clamp(15px, 3vh, 22px); }
.kqc-num.merged { font-size: clamp(17px, 3.5vh, 27px); }
.kqc-num.heavy.merged { font-size: clamp(18px, 3.8vh, 29px); }
.kqc-vnum { transform: translate(0, -50%); font-size: clamp(16px, 3vh, 22px); }
.kqc-vnum.player { color: #ff7a5c; }
.kqc-num.immune { font-size: 20px; color: #bfe6ff; }
.kqc-stone-cue {
  position: absolute;
  top: 45%;
  left: 50%;
  transform: translate(-50%, -50%);
  color: #fff3d4;
  background: #42220f;
  border: 1px solid #ffc67b;
  border-radius: 999px;
  padding: 4px 10px;
  font: 16px var(--sc);
}
.kqc-pips { position: absolute; transform: translate(-50%, -100%); transform-origin: 50% 100%; display: flex; flex-direction: column; align-items: center; gap: 2px; }
.kqc-pips .bar { width: 46px; height: 6px; border: 1px solid rgba(0,0,0,0.85); background: rgba(10,8,6,0.75); box-shadow: 0 0 0 1px rgba(240,226,196,0.45); position: relative; }
.kqc-pips .bar i { position: absolute; left: 0; top: 0; bottom: 0; background: repeating-linear-gradient(90deg, #f08a3c 0 7px, #8f2c10 7px 8px); }
.kqc-pips .tag { font-family: var(--sc); font-size: 12px; color: #d8efff; background: rgba(10,18,28,0.8); padding: 0 5px; border: 1px solid rgba(190,225,250,0.7); border-radius: 2px; }
.kqc-pips .tag.immune { color: #e9e2d0; border-color: rgba(233,226,208,0.6); background: rgba(20,16,10,0.8); }
.kqc-pips .name { font-family: var(--sc); font-size: 13px; letter-spacing: 0.05em; color: #ffd9a0; text-shadow: 0 0 3px #000, 0 1px 1px #000; white-space: nowrap; }
.kqc-pips.elite .bar { width: 64px; height: 7px; box-shadow: 0 0 0 1px rgba(255,190,110,0.85), 0 0 6px rgba(255,140,60,0.45); }
.kqc-pips.finish .bar { box-shadow: 0 0 0 1px #fff, 0 0 8px rgba(255,255,255,0.8); }
.kqc-pips .tag.finish { color: #1a1008; background: #fff3dc; border-color: #fff; }
.kqc-title { position: absolute; left: 50%; top: 71%; transform: translate(-50%, -50%); text-align: center; pointer-events: none; opacity: 0;
  transition: opacity 0.45s ease-out, transform 2.6s ease-out; white-space: nowrap; }
.kqc-title.show { opacity: 1; transform: translate(-50%, -50%) scale(1.04); }
.kqc-title .t { font-family: var(--sc); font-size: 54px; letter-spacing: 0.16em; color: #f6e7c4; text-transform: uppercase;
  text-shadow: 0 2px 4px #000, 0 0 22px rgba(0,0,0,0.85), 0 0 40px rgba(120,30,8,0.55); }
.kqc-title .e { font-family: var(--hand); font-size: 28px; color: #ffcf8a; margin-top: 2px; text-shadow: 0 1px 3px #000, 0 0 12px rgba(0,0,0,0.9); }
.kqc-title .rule { height: 2px; width: 70%; margin: 8px auto 6px; background: linear-gradient(90deg, transparent, #e9c48c 20%, #fff2d0 50%, #e9c48c 80%, transparent); box-shadow: 0 1px 2px #000; }
html[data-kq-reduced-motion] .kqc-title, html[data-kq-reduced-motion] .kqc-title.show { transform: translate(-50%, -50%); transition: opacity 0.3s; }
.kqc-arrow { position: absolute; width: 0; height: 0; }
.kqc-arrow svg { position: absolute; left: -20px; top: -20px; width: 40px; height: 40px; overflow: visible; filter: drop-shadow(0 1px 2px rgba(0,0,0,0.9)); }
html[data-kq-contrast] .kqc-vitals, html[data-kq-contrast] .kqc-bann, html[data-kq-contrast] .kqc-boss { background: #0d0a07; opacity: 1; border: 1px solid #f3e6c8; }
html[data-kq-contrast] .kqc-track { border-color: #fff; background: #000; }
html[data-kq-contrast] .kqc-tell span { background: #000; border: 1px solid #fff; border-left-width: 4px; }
html[data-kq-contrast] .kqc-pips .bar { box-shadow: 0 0 0 1px #fff; }
`;

let cssInstalled = false;
function installCss(): void {
  if (cssInstalled || typeof document === 'undefined') return;
  cssInstalled = true;
  const s = document.createElement('style');
  s.id = 'kq-combat-css';
  s.textContent = CSS;
  document.head.append(s);
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

interface FloatNum {
  el: HTMLElement;
  x: number;
  y: number;
  z: number;
  age: number;
  life: number;
  dx: number;
  /** Numbers on the same target within MERGE_S add up into one (enemy id, 'in', 'heal'). */
  key?: string;
  value?: number;
  cls?: string;
  /** Screen-space number beside the vitals (incoming damage, heals): x/y are pixels. */
  screen?: boolean;
  /** The target's body (half width, top and base heights, m): the number keeps beside it. */
  span?: NumberSpan;
}

/** The body a floating number keeps clear of. */
export interface NumberSpan {
  /** Half width (m). */
  r: number;
  /** World y of its crown and its base. */
  top: number;
  base: number;
}

/**
 * Where a floating number goes on screen (round 6: "the numbers covered the target"): beside the
 * target's projected body — the side its drift picked — never on it, inside the screen, below the
 * boss bar. `cx`, `cy` is the projected hit point, `half` the body's projected half width (px),
 * `topY` / `baseY` its projected crown and base. Pure (unit-tested).
 */
export function placeNumber(o: { cx: number; cy: number; half: number; topY: number; baseY: number; side: number; t: number; lift: number; W: number; H: number; floor: number; w?: number }): { x: number; y: number } {
  const w = o.w ?? 40;
  const gap = 12 + w * 0.5;
  const side = o.side >= 0 ? 1 : -1;
  let x = o.cx + side * (o.half + gap + 10 * o.t);
  // off the screen's edge: the other side, and if the body fills the view, above its crown
  const margin = w * 0.5 + 8;
  let y = o.cy - o.lift;
  if (x > o.W - margin || x < margin) {
    const alt = o.cx - side * (o.half + gap + 10 * o.t);
    if (alt <= o.W - margin && alt >= margin) x = alt;
    else {
      x = Math.max(margin, Math.min(o.W - margin, o.cx + side * 24));
      y = Math.min(y, o.topY - 22 - o.lift);
      // a crown above the screen: the number keeps to the top band below the boss bar
      if (y < o.floor) y = Math.min(o.floor + 6, o.baseY + 24);
    }
  }
  y = Math.max(o.floor, Math.min(o.H - 60, y));
  return { x, y };
}

/**
 * A number (centred on `x`, `y`, `w` × `h` px: `.kqc-num` is translated −50 %) that would land on the caption column goes
 * just below it (round 14, R14-6: on a phone „◆ Knoten frei – jetzt zuschlagen!“ wraps to two lines
 * and the damage numbers were drawn over it). Pure (unit-tested).
 */
export function clearOfRect(x: number, y: number, w: number, h: number, r: { left: number; right: number; top: number; bottom: number } | null): number {
  if (!r || r.right <= r.left || r.bottom <= r.top) return y;
  const overlapX = x + w / 2 > r.left && x - w / 2 < r.right;
  const overlapY = y + h / 2 > r.top && y - h / 2 < r.bottom;
  return overlapX && overlapY ? r.bottom + h / 2 + 4 : y;
}

/** Hits on one target within this time show as one number (a clump of digits read as noise). */
const MERGE_S = 0.35;

export interface PipTarget {
  id: string;
  x: number;
  y: number;
  z: number;
  frac: number;
  gebannt: boolean;
  immune: boolean;
  show: boolean;
  /** Distance from the camera (m): bars shrink with it and nearer ones sit on top. */
  dist?: number;
  /** Elite name over the bar. */
  title?: string;
  /** Elite low enough for the Gnadenstoß. */
  finish?: boolean;
  /** Combat variety pass: what to read about it — its guard, its veil, its mirror, its call. */
  trait?: 'guard' | 'veil' | 'mirror' | 'caller' | 'reform' | 'crust' | 'cracked' | 'bare';
}

/** An ability slot (dock 'vitals' 30). */
export interface SkillSlot {
  id: 'ausfall' | 'erdstoss' | 'wirbel';
  name: string;
  key: string;
  /** 0..1 of the cooldown passed (1 = ready). */
  frac: number;
  /** Seconds left. */
  left: number;
  tired: boolean;
}

const SKILL_GLYPH: Record<SkillSlot['id'], string> = {
  // a thrust: a line with an arrowhead
  ausfall: '<path d="M3 12h15"/><path d="M13 6l6 6-6 6"/>',
  // a blow into the ground: a stroke down onto two rings
  erdstoss: '<path d="M12 2v10"/><path d="M8 9l4 4 4-4"/><ellipse cx="12" cy="18" rx="9" ry="3"/><ellipse cx="12" cy="18" rx="4.5" ry="1.4"/>',
  // a whirl: a spiral
  wirbel: '<path d="M12 12a2 2 0 1 1 2 2 4 4 0 1 1-4-4 6 6 0 1 1 6 6 8 8 0 0 1-8-8"/>',
};
const TRAIT_TAG: Record<NonNullable<PipTarget['trait']>, string> = { guard: 'Deckung', veil: 'Schleier', mirror: 'Spiegel', caller: 'Rufer', reform: 'formt sich neu', crust: 'Kruste', cracked: 'Riss – Wuchthieb!', bare: 'Kruste gebrochen' };

/**
 * Which caption line to drop (index, or −1 for none), given which lines are pinned, oldest first:
 * at most `max` unpinned lines (the oldest unpinned of the lowest `ranks` goes) and `max + 1` lines in all. One unpinned
 * line at a time (round thirteen R13-1: at every boss opening the telegraph and „◆ Knoten frei –
 * jetzt zuschlagen!“ stood together and the second covered the Aktion pill): the newest wins.
 */
export function captionToDrop(pins: readonly boolean[], max = 1, ranks: readonly number[] = []): number {
  const loose = pins.filter((p) => !p).length;
  if (loose > max || pins.length > max + 1) {
    // the unpinned line of the lowest rank goes, the oldest of that rank: an info line („prallt ab“)
    // never pushes out a telegraph the player must dodge (review of round thirteen)
    let i = -1;
    for (let j = 0; j < pins.length; j++) if (!pins[j] && (i < 0 || (ranks[j] ?? 0) < (ranks[i] ?? 0))) i = j;
    return i >= 0 ? i : 0;
  }
  return -1;
}

/** A caption's rank for `captionToDrop`: a boss line 2, a plain telegraph 1, an info line 0. */
export function captionRank(cls: string): number {
  return cls.includes('boss') ? 2 : cls.includes('info') ? 0 : 1;
}

export interface Docker {
  dock(area: 'vitals' | 'boss' | 'feed', el: HTMLElement, order?: number): void;
}

const _v = new Vector3();

export class CombatHud {
  readonly vitals: HTMLElement;
  readonly bannEl: HTMLElement;
  readonly bossEl: HTMLElement;
  readonly layer: HTMLElement;
  private readonly hp: { row: HTMLElement; fill: HTMLElement; ghost: HTMLElement; num: HTMLElement };
  private readonly st: { row: HTMLElement; fill: HTMLElement; ghost: HTMLElement; num: HTMLElement };
  private readonly pips: HTMLElement[] = [];
  private readonly bossName: HTMLElement;
  private readonly bossFill: HTMLElement;
  private readonly bossGhost: HTMLElement;
  private readonly bossSub: HTMLElement;
  private readonly bossTrack: HTMLElement;
  private readonly vignette: HTMLElement;
  private readonly low: HTMLElement;
  private readonly stoneCue = el('div', 'kqc-stone-cue');

  setStoneCue(text: string | null): void {
    this.stoneCue.hidden = text === null;
    if (text !== null && this.stoneCue.textContent !== text) this.stoneCue.textContent = text;
  }

  hasPip(id: string): boolean {
    return this.pipEls.has(id);
  }

  /** The caption column (the phone boss band measures it: ui/bossBand.ts). */
  readonly tell: HTMLElement;
  private readonly nums: FloatNum[] = [];
  private readonly pipEls = new Map<string, { root: HTMLElement; fill: HTMLElement; tag: HTMLElement; name: HTMLElement }>();
  private titleEl: HTMLElement | null = null;
  private readonly arrows = new Map<string, { el: HTMLElement; life: number }>();
  private vig = 0;
  private side = 1;
  /** A reveal / staged climax is on (last frame): no edge arrows. */
  private stagedNow = false;
  private bossKey = '';
  private deniedT = 0;
  readonly skillsEl: HTMLElement;
  private readonly skillEls = new Map<string, { root: HTMLElement; key: HTMLElement; cd: HTMLElement; ready: boolean }>();
  private readonly dazzleEl: HTMLElement;

  constructor(docker: Docker, layer: HTMLElement) {
    this.stoneCue.setAttribute('role', 'status');
    this.stoneCue.hidden = true;
    layer.append(this.stoneCue);
    installCss();
    this.layer = layer;
    layer.classList.remove('kq-hidden');
    layer.classList.add('kqc-layer');
    // under the story layer: damage numbers never print over the dialogue text
    layer.style.zIndex = '14';
    const bar = (cls: string, label: string) => {
      const row = el('div', `kqc-row ${cls}`);
      row.setAttribute('role', 'meter');
      row.setAttribute('aria-label', label);
      row.setAttribute('aria-valuemin', '0');
      const track = el('div', 'kqc-track');
      const ghost = el('div', 'ghost');
      const fill = el('div', 'fill');
      track.append(ghost, fill);
      const num = el('span', 'num', '100');
      row.append(el('span', 'lbl', label), track, num);
      return { row, fill, ghost, num };
    };
    this.vitals = el('div', 'kqc-vitals');
    this.vitals.dataset.testid = 'combat-vitals';
    this.hp = bar('kqc-hp', 'Lebenskraft');
    this.st = bar('kqc-st', 'Atem');
    this.vitals.append(this.hp.row, this.st.row);
    this.bannEl = el('div', 'kqc-bann');
    this.bannEl.dataset.testid = 'combat-bann';
    this.bannEl.append(el('span', 'lbl', 'Bannlicht'));
    this.bannEl.setAttribute('role', 'meter');
    this.bannEl.setAttribute('aria-label', 'Bannlicht-Ladungen');
    this.bossEl = el('div', 'kqc-boss');
    this.bossEl.dataset.testid = 'combat-boss';
    this.bossEl.style.display = 'none';
    this.bossName = el('div', 'name');
    this.bossTrack = el('div', 'kqc-track');
    this.bossGhost = el('div', 'ghost');
    this.bossFill = el('div', 'fill');
    this.bossTrack.append(this.bossGhost, this.bossFill);
    this.bossSub = el('div', 'sub');
    this.bossEl.append(this.bossName, this.bossTrack, this.bossSub);
    docker.dock('vitals', this.vitals, 10);
    docker.dock('vitals', this.bannEl, 20);
    docker.dock('boss', this.bossEl, 0);
    this.skillsEl = el('div', 'kqc-skills');
    this.skillsEl.dataset.testid = 'combat-skills';
    this.skillsEl.setAttribute('aria-label', 'Fähigkeiten');
    this.skillsEl.style.display = 'none';
    docker.dock('vitals', this.skillsEl, 25);
    this.vignette = el('div', 'kqc-vignette');
    this.low = el('div', 'kqc-low');
    this.tell = el('div', 'kqc-tell');
    this.tell.setAttribute('aria-live', 'polite');
    this.dazzleEl = el('div', 'kqc-dazzle');
    this.dazzleEl.append(el('span', '', 'Geblendet'));
    layer.append(this.low, this.vignette, this.dazzleEl, this.tell);
  }

  /** The ability slots (none unlocked: the row hides). */
  setSkills(list: readonly SkillSlot[], calm: boolean): void {
    this.skillsEl.style.display = list.length ? '' : 'none';
    this.skillsEl.classList.toggle('calm', calm && list.every((s) => s.frac >= 1));
    for (const s of list) {
      let e = this.skillEls.get(s.id);
      if (!e) {
        const root = el('div', 'kqc-skill');
        root.dataset.skill = s.id;
        root.setAttribute('role', 'img');
        root.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${SKILL_GLYPH[s.id]}</svg>`;
        const cd = el('span', 'cd');
        const key = el('span', 'k');
        root.append(cd, key);
        this.skillsEl.append(root);
        e = { root, key, cd, ready: true };
        this.skillEls.set(s.id, e);
      }
      const ready = s.frac >= 1;
      e.root.style.setProperty('--f', s.frac.toFixed(3));
      e.root.classList.toggle('ready', ready && !s.tired);
      e.root.classList.toggle('tired', ready && s.tired);
      if (ready && !e.ready) {
        e.root.classList.remove('flash');
        void e.root.offsetWidth;
        e.root.classList.add('flash');
      }
      e.ready = ready;
      const cd = ready ? '' : String(Math.ceil(s.left));
      if (e.cd.textContent !== cd) e.cd.textContent = cd;
      if (e.key.textContent !== s.key) e.key.textContent = s.key;
      const label = `${s.name} (${s.key})${ready ? '' : `, noch ${Math.ceil(s.left)} s`}`;
      if (e.root.getAttribute('aria-label') !== label) e.root.setAttribute('aria-label', label);
    }
    for (const [id, e] of this.skillEls)
      if (!list.some((s) => s.id === id)) {
        e.root.remove();
        this.skillEls.delete(id);
      }
  }

  setVitals(o: { hp: number; max: number; st: number; stMax: number; exhausted: boolean; bann: number; bannMax: number; bannFrac: number; calm: boolean; key: string }): void {
    const hpF = Math.max(0, Math.min(1, o.hp / Math.max(1, o.max)));
    const stF = Math.max(0, Math.min(1, o.st / Math.max(1, o.stMax)));
    this.hp.fill.style.transform = `scaleX(${hpF})`;
    this.hp.ghost.style.transform = `scaleX(${hpF})`;
    this.hp.num.textContent = String(Math.ceil(o.hp));
    this.hp.row.setAttribute('aria-valuenow', String(Math.ceil(o.hp)));
    this.hp.row.setAttribute('aria-valuemax', String(Math.round(o.max)));
    this.hp.row.classList.toggle('low', hpF < 0.3);
    this.st.fill.style.transform = `scaleX(${stF})`;
    this.st.ghost.style.transform = `scaleX(${stF})`;
    this.st.num.textContent = String(Math.floor(o.st));
    this.st.row.setAttribute('aria-valuenow', String(Math.floor(o.st)));
    this.st.row.classList.toggle('out', o.exhausted);
    this.deniedT = Math.max(0, this.deniedT - 1 / 60);
    this.st.row.classList.toggle('denied', this.deniedT > 0);
    this.vitals.classList.toggle('calm', o.calm && hpF >= 0.999 && stF >= 0.999);
    this.bannEl.classList.toggle('calm', o.calm && o.bann >= o.bannMax);
    while (this.pips.length < o.bannMax) {
      const p = el('span', 'kqc-pip');
      p.append(el('i'));
      this.bannEl.append(p);
      this.pips.push(p);
    }
    while (this.pips.length > o.bannMax) this.pips.pop()?.remove();
    this.pips.forEach((p, i) => {
      const full = i < o.bann;
      const f = full ? 1 : i === o.bann ? o.bannFrac : 0;
      p.classList.toggle('full', full);
      (p.firstChild as HTMLElement).style.height = `${Math.round(f * 100)}%`;
    });
    this.bannEl.setAttribute('aria-valuenow', String(o.bann));
    let key = this.bannEl.querySelector('.key');
    if (!key) {
      key = el('span', 'key');
      this.bannEl.append(key);
    }
    if (key.textContent !== o.key) key.textContent = o.key;
  }

  /** Flash the Atem bar (not enough breath / no charge). */
  denied(): void {
    this.deniedT = 0.4;
  }

  setBoss(b: { name: string; frac: number; phase: number; phases: number; marks: readonly number[]; sub: string; weak: boolean } | null): void {
    if (!b) {
      this.bossEl.style.display = 'none';
      this.bossKey = '';
      return;
    }
    this.bossEl.style.display = '';
    const key = `${b.name}|${b.marks.join(',')}`;
    if (key !== this.bossKey) {
      this.bossKey = key;
      this.bossName.textContent = b.name;
      this.bossTrack.querySelectorAll('.mark').forEach((m) => m.remove());
      for (const m of b.marks) {
        const i = el('i', 'mark');
        i.style.left = `${m * 100}%`;
        this.bossTrack.append(i);
      }
    }
    const f = Math.max(0, Math.min(1, b.frac));
    this.bossFill.style.transform = `scaleX(${f})`;
    this.bossGhost.style.transform = `scaleX(${f})`;
    const sub = b.sub || `Phase ${b.phase} von ${b.phases}`;
    if (this.bossSub.textContent !== sub) this.bossSub.textContent = sub;
    this.bossEl.classList.toggle('weak', b.weak);
  }

  /**
   * A short caption for a telegraph (or info line); `cls` boss / info. A `pin`ned line (a rule taught
   * once, e.g. the first reform) is never pushed out by the telegraphs that follow it; it leaves
   * when its time is up.
   */
  caption(text: string, cls = '', ms = 1400, pin = false): void {
    // the same words again: the line on screen stays (no stack of „hebt einen Quader – Wurf!“)
    for (const c of [...this.tell.children]) if (c.textContent === text && !c.classList.contains('gone')) c.remove();
    const s = el('span', cls);
    // German closing quotes use a glyph that can otherwise wrap as an opening quote.
    for (const part of text.split(/(\S+[“’»])/u)) {
      if (/[“’»]$/u.test(part)) {
        const word = document.createElement('bdi');
        word.style.whiteSpace = 'nowrap';
        word.textContent = part;
        s.append(word);
      } else if (part) s.append(part);
    }
    if (pin) s.classList.add('pin');
    this.tell.append(s);
    // one line at a time (round thirteen R13-1; round 5: three telegraphs stacked), pinned ones aside
    const drop = () => {
      const lines = [...this.tell.children];
      return captionToDrop(lines.map((c) => c.classList.contains('pin')), 1, lines.map((c) => captionRank(c.className)));
    };
    for (let i = drop(); i >= 0; i = drop()) this.tell.children[i]?.remove();
    setTimeout(() => s.classList.add('gone'), ms);
    setTimeout(() => s.remove(), ms + 400);
  }

  /** A boss's title card ("DER PIKEUR — Herr der Meute") for `ms`. */
  title(name: string, epithet: string): void {
    this.hideTitle(true);
    const card = el('div', 'kqc-title');
    card.dataset.testid = 'combat-title';
    card.setAttribute('role', 'status');
    card.append(el('div', 't', name), el('div', 'rule'), el('div', 'e', epithet));
    this.layer.append(card);
    this.titleEl = card;
    requestAnimationFrame(() => card.classList.add('show'));
  }

  /** The title card fades (the caller counts game time, so ?manual stepping and pauses hold it). */
  hideTitle(now = false): void {
    // a card still fading out goes at once when the next one comes (two cards, both with the testid)
    if (now) for (const old of this.layer.querySelectorAll('.kqc-title')) if (old !== this.titleEl) old.remove();
    const card = this.titleEl;
    if (!card) return;
    this.titleEl = null;
    if (now) {
      card.remove();
      return;
    }
    card.classList.remove('show');
    // each fading card owns its timer: a later hide must not cancel an earlier card's removal
    setTimeout(() => card.remove(), 600);
  }

  /** A floating number at a world point. */
  number(text: string, x: number, y: number, z: number, cls = '', key?: string, span?: NumberSpan): void {
    const v = Number(text);
    if (key && Number.isFinite(v)) {
      const n = this.nums.find((q) => q.key === key && q.age < MERGE_S);
      if (n) {
        n.value = (n.value ?? 0) + v;
        n.el.textContent = String(n.value);
        n.el.classList.add('merged');
        if (cls.includes('heavy')) n.el.classList.add('heavy');
        n.age = Math.min(n.age, 0.08);
        return;
      }
    }
    const e = el('div', `kqc-num ${cls}`, text);
    this.layer.append(e);
    // alternate sides per target so two quick numbers do not sit on each other
    this.side = -this.side;
    this.nums.push({ el: e, x, y, z, age: 0, life: cls.includes('heavy') ? 1.1 : 0.85, dx: this.side * (6 + Math.random() * 10), key, value: Number.isFinite(v) ? v : undefined, cls, span });
    while (this.nums.length > 24) this.nums.shift()?.el.remove();
  }

  /**
   * Incoming damage (−N, red) and heals (+N) beside the Lebenskraft bar, never in the world: in
   * first person a number in front of the camera lands on the attacker and reads as your own hit.
   */
  vitalNumber(amount: number, kind: 'in' | 'heal'): void {
    const r = this.vitals.getBoundingClientRect();
    const n = this.nums.find((q) => q.key === kind && q.screen && q.age < 0.5);
    if (n) {
      n.value = (n.value ?? 0) + amount;
      n.el.textContent = `${kind === 'in' ? '−' : '+'}${Math.round(n.value)}`;
      n.age = Math.min(n.age, 0.1);
      return;
    }
    const e = el('div', `kqc-num kqc-vnum ${kind === 'in' ? 'player' : 'heal'}`, `${kind === 'in' ? '−' : '+'}${Math.round(amount)}`);
    this.layer.append(e);
    const x = (r.width ? r.right : 190) + 26;
    const y = (r.height ? r.top + r.height * 0.3 : 400) + (kind === 'heal' ? 26 : 0);
    this.nums.push({ el: e, x, y, z: 0, age: 0, life: 1.1, dx: 0, key: kind, value: amount, screen: true });
  }

  /** The player was hit (0..1 strength). */
  hurt(k: number): void {
    this.vig = Math.max(this.vig, Math.min(1, k));
  }

  /** Off-screen attacker arrow at the screen edge (bearing relative to the view, radians, + = right). */
  arrow(id: string, rel: number): void {
    if (this.stagedNow) return;
    let a = this.arrows.get(id);
    if (!a) {
      const e = el('div', 'kqc-arrow');
      e.innerHTML = `<svg viewBox="-20 -20 40 40"><path d="M-10 6 L0 -11 L10 6" fill="none" stroke="#ffb35a" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/><path d="M-5.5 12 L0 3 L5.5 12" fill="none" stroke="#ffe2b0" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
      this.layer.append(e);
      a = { el: e, life: 0 };
      this.arrows.set(id, a);
    }
    a.life = 0.6;
    const W = window.innerWidth;
    const H = window.innerHeight;
    const cx = W / 2;
    const cy = H / 2;
    const rx = W / 2 - 46;
    const ry = H / 2 - 46;
    const x = cx + Math.sin(rel) * rx;
    const y = cy - Math.cos(rel) * ry;
    a.el.style.left = `${x}px`;
    a.el.style.top = `${y}px`;
    a.el.style.transform = `rotate(${rel}rad)`;
  }

  frame(o: { dt: number; camera: PerspectiveCamera; reducedFlash: boolean; reducedMotion: boolean; lowHp: number; pips: PipTarget[]; dazzle?: number; staged?: boolean }): void {
    const W = window.innerWidth;
    const H = window.innerHeight;
    const cam = o.camera;
    this.stagedNow = o.staged === true;
    const project = (x: number, y: number, z: number): { x: number; y: number; ok: boolean } => {
      _v.set(x, y, z).project(cam);
      return { x: (_v.x * 0.5 + 0.5) * W, y: (-_v.y * 0.5 + 0.5) * H, ok: _v.z < 1 && _v.z > -1 && Math.abs(_v.x) < 1.2 && Math.abs(_v.y) < 1.2 };
    };
    // damage numbers rise and fade, clear of the caption column (R14-6)
    const tellRect = this.nums.length && this.tell.childElementCount ? this.tell.getBoundingClientRect() : null;
    for (let i = this.nums.length - 1; i >= 0; i--) {
      const n = this.nums[i];
      n.age += o.dt;
      const t = n.age / n.life;
      if (t >= 1) {
        n.el.remove();
        this.nums.splice(i, 1);
        continue;
      }
      const p = n.screen ? { x: n.x, y: n.y, ok: true } : project(n.x, n.y, n.z);
      n.el.style.display = p.ok ? '' : 'none';
      const lift = o.reducedMotion ? 0 : (n.screen ? 22 : 30) * t;
      // never on the boss bar: outgoing numbers stay below its bottom edge
      const floor = !n.screen && this.bossEl.style.display !== 'none' ? this.bossEl.getBoundingClientRect().bottom + 22 : 24;
      if (n.screen || !p.ok) {
        n.el.style.left = `${p.x + n.dx * (o.reducedMotion ? 0 : t)}px`;
        n.el.style.top = `${Math.max(floor, p.y - lift)}px`;
      } else {
        // beside the body, not on it (round 6): its projected half width from the camera distance
        _v.set(n.x, n.y, n.z).applyMatrix4(cam.matrixWorldInverse);
        const depth = Math.max(0.3, -_v.z);
        const focal = H / (2 * Math.tan((cam.fov * Math.PI) / 360));
        const span = n.span ?? { r: 0.5, top: n.y + 0.6, base: n.y - 0.8 };
        const half = (span.r * focal) / depth;
        const topY = project(n.x, span.top, n.z).y;
        const baseY = project(n.x, span.base, n.z).y;
        const w = Math.max(24, n.el.offsetWidth || 40);
        const q = placeNumber({ cx: p.x, cy: p.y, half, topY, baseY, side: n.dx, t: o.reducedMotion ? 0 : t, lift, W, H, floor, w });
        n.el.style.left = `${q.x}px`;
        n.el.style.top = `${clearOfRect(q.x, q.y, w, 24, tellRect)}px`;
      }
      n.el.style.opacity = String(t < 0.7 ? 1 : 1 - (t - 0.7) / 0.3);
    }
    // hp pips over enemies; never over the HUD's own zones (playtest: an 'UNGREIFBAR' tag over
    // the quest tracker): a pip that would land in the tracker / top-left column is pushed below it
    const seen = new Set<string>();
    const zones: DOMRect[] = [];
    if (o.pips.some((t) => t.show)) {
      for (const sel of ['[data-testid="quest-tracker"]', '[data-testid="hud-topleft"]']) {
        const r = document.querySelector(sel)?.getBoundingClientRect();
        if (r && r.width > 0 && r.height > 0) zones.push(r);
      }
    }
    for (const t of o.pips) {
      if (!t.show) continue;
      const p = project(t.x, t.y, t.z);
      if (!p.ok) continue;
      seen.add(t.id);
      let e = this.pipEls.get(t.id);
      if (!e) {
        const root = el('div', 'kqc-pips');
        const name = el('span', 'name');
        const bar = el('div', 'bar');
        const fill = el('i');
        bar.append(fill);
        const tag = el('span', 'tag');
        root.append(name, tag, bar);
        this.layer.append(root);
        e = { root, fill, tag, name };
        this.pipEls.set(t.id, e);
      }
      // anchored over the body: the bar shrinks with distance, nearer bars on top
      const d = t.dist ?? 8;
      const sc = Math.max(0.62, Math.min(1.25, 9 / Math.max(1, d)));
      let py = p.y;
      for (const z of zones) if (p.x > z.left - 60 && p.x < z.right + 60 && py < z.bottom + 34 && py > z.top) py = z.bottom + 34;
      e.root.style.left = `${p.x}px`;
      e.root.style.top = `${py}px`;
      e.root.style.transform = `translate(-50%, -100%) scale(${sc.toFixed(3)})`;
      e.root.style.zIndex = String(Math.max(1, 200 - Math.round(d * 4)));
      e.root.style.opacity = String(Math.max(0.45, Math.min(1, 1.25 - d / 40)));
      e.fill.style.width = `${Math.round(Math.max(0, Math.min(1, t.frac)) * 100)}%`;
      const tag = t.finish ? 'Gnadenstoß' : t.gebannt ? 'gebannt' : t.immune ? 'ungreifbar' : t.trait ? TRAIT_TAG[t.trait] : '';
      if (e.tag.textContent !== tag) e.tag.textContent = tag;
      e.tag.style.display = tag ? '' : 'none';
      e.tag.classList.toggle('immune', !t.gebannt && t.immune && !t.finish);
      e.tag.classList.toggle('finish', !!t.finish);
      for (const k of ['guard', 'veil', 'mirror', 'caller', 'reform', 'crust', 'cracked', 'bare'] as const) e.tag.classList.toggle(k, !t.finish && !t.gebannt && !t.immune && t.trait === k);
      const nm = t.title ?? '';
      if (e.name.textContent !== nm) e.name.textContent = nm;
      e.name.style.display = nm ? '' : 'none';
      e.root.classList.toggle('elite', !!t.title);
      e.root.classList.toggle('finish', !!t.finish);
    }
    for (const [id, e] of this.pipEls)
      if (!seen.has(id)) {
        e.root.remove();
        this.pipEls.delete(id);
      }
    // arrows fade; a boss reveal or a staged climax clears them at once (nothing at the frame's edge)
    for (const [id, a] of this.arrows) {
      a.life -= o.staged ? 99 : o.dt;
      a.el.style.opacity = String(Math.max(0, Math.min(1, a.life / 0.3)));
      if (a.life <= 0) {
        a.el.remove();
        this.arrows.delete(id);
      }
    }
    // frost vignette when hit; low Lebenskraft darkens the edges (≤ 25 % with reduced flash)
    this.vig = Math.max(0, this.vig - o.dt * 2.2);
    const cap = o.reducedMotion || o.reducedFlash ? 0.25 : 1;
    this.vignette.style.opacity = String(Math.min(cap, this.vig));
    const pulse = o.reducedMotion || o.reducedFlash ? 1 : 0.8 + 0.2 * Math.sin(performance.now() / 160);
    this.low.style.opacity = String(Math.min(cap, o.lowHp * 0.9 * pulse));
    const dazzle = o.dazzle ?? 0;
    const steady = o.reducedMotion && dazzle > 0;
    this.dazzleEl.classList.toggle('steady', steady);
    this.dazzleEl.style.opacity = String(steady ? 1 : Math.min(o.reducedFlash ? 0.2 : 0.38, dazzle * 0.35));
  }

  clearWorld(): void {
    this.tell.replaceChildren();
    for (const n of this.nums) n.el.remove();
    this.nums.length = 0;
    for (const e of this.pipEls.values()) e.root.remove();
    this.pipEls.clear();
  }
}
