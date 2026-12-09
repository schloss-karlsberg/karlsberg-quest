/**
 * Game-time level receipts: one per level-up, short („Stufe 7 · 1 Talentpunkt“). Levels earned at
 * the same moment (one big payout) share one receipt that names the last level and the points they
 * gave together; a level earned later always gets its own.
 */
import { charmSlots } from '../../rpg/stats';
import { h, svg } from '../../ui/dom';
import { roman } from './icons';

export interface LevelCardRequest {
  level: number;
  /** Levels gained with this card. */
  gained: number;
  /** Unspent talent points after it. */
  points: number;
  /** What the levels were earned for, in place of „Erfahrung gesammelt“ (the tour's completion). */
  label?: string;
}

const MEDAL = (n: string) => `<svg viewBox="0 0 96 96" aria-hidden="true">
  <defs><radialGradient id="kqp-medal-g" cx="40%" cy="35%" r="70%"><stop offset="0" stop-color="#f6e3ad"/><stop offset=".55" stop-color="#c99b44"/><stop offset="1" stop-color="#6e4c1c"/></radialGradient></defs>
  <circle cx="48" cy="48" r="44" fill="url(#kqp-medal-g)"/>
  <circle cx="48" cy="48" r="44" fill="none" stroke="#4e3412" stroke-width="2"/>
  <circle class="kqp-ring" cx="48" cy="48" r="37" fill="none" stroke="#3a2610" stroke-width="1.8" stroke-dasharray="233" stroke-dashoffset="233"/>
  ${Array.from({ length: 12 }, (_, i) => {
    const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
    return `<path class="kqp-leaf" style="transition-delay:${(0.35 + i * 0.05).toFixed(2)}s" d="M${(48 + Math.cos(a) * 40.5).toFixed(1)} ${(48 + Math.sin(a) * 40.5).toFixed(1)} l ${(Math.cos(a + 1.9) * 3).toFixed(1)} ${(Math.sin(a + 1.9) * 3).toFixed(1)}" stroke="#3a2610" stroke-width="1.6" stroke-linecap="round"/>`;
  }).join('')}
  <text class="kqp-numeral" x="48" y="${n.length > 3 ? 57 : 60}" text-anchor="middle" font-family="'IM Fell English SC', Georgia, serif" font-size="${n.length > 3 ? 22 : n.length > 2 ? 27 : 33}" fill="#2a1a08">${n}</text>
</svg>`;

/** A skill unlock merged into the level card (built by the skills system). */
export interface MergedSkillRow {
  name: string;
  tier: string;
  key: string;
  desc: string;
}

/** The card's clock after a dismissal: straight into its fade-out (never back in time). */
export function dismissedClock(t: number, duration: number): number {
  return Math.max(t, duration - LevelCards.FADE);
}

export class LevelCards {
  readonly root: HTMLElement;
  private readonly queued: { level: number; gained: number; label?: string; at: number }[] = [];
  private time = 0;
  private current: { el: HTMLElement; t: number; req: LevelCardRequest } | null = null;
  private stamped = false;
  static readonly DURATION = 3.2;
  /** Seconds of fade-out at the end. */
  static readonly FADE = 0.6;
  onStamp: ((req: LevelCardRequest) => void) | null = null;
  /** Called as the card comes up: the skill unlocks waiting right now (they show on this card). */
  absorb: (() => MergedSkillRow[]) | null = null;
  private duration = LevelCards.DURATION;

  constructor(parent: HTMLElement, private readonly pointsNow: () => number) {
    this.root = h('div.kqp-cards', { 'aria-live': 'polite' });
    parent.append(this.root);
  }

  push(level: number, label?: string): void {
    const last = this.queued.at(-1);
    if (last && last.at === this.time) {
      last.level = Math.max(last.level, level);
      last.gained++;
      last.label ??= label;
      return;
    }
    this.queued.push({ level, gained: 1, label, at: this.time });
  }

  get waitingSeconds(): number {
    return this.queued.length ? this.time - this.queued[0]!.at : 0;
  }

  get showing(): LevelCardRequest | null {
    return this.current?.req ?? null;
  }

  /** Something to show or on screen (it asks the card director for the slot). */
  get wants(): boolean {
    return !!this.current || this.queued.length > 0;
  }

  get held(): boolean {
    return !!this.current?.el.classList.contains('kqp-held');
  }

  /** Advance (game seconds). `hold` keeps the card back / makes it step aside. */
  frame(dt: number, reduced: boolean, hold: boolean): void {
    this.time += dt;
    if (!this.current) {
      if (hold) return;
      const queued = this.queued.shift();
      if (!queued) return;
      const req = { level: queued.level, label: queued.label, gained: queued.gained, points: this.pointsNow() };
      const rows = this.absorb?.() ?? [];
      this.duration = LevelCards.DURATION + Math.min(1, rows.length) * 1.2;
      this.current = { el: this.build(req, reduced, rows), t: 0, req };
      this.stamped = false;
      this.root.append(this.current.el);
      requestAnimationFrame(() => this.current?.el.classList.add('kqp-in'));
      return;
    }
    const c = this.current;
    c.el.classList.toggle('kqp-held', hold);
    if (hold) return;
    c.t += dt;
    if (!this.stamped && c.t >= 0.9) {
      this.stamped = true;
      c.el.classList.add('kqp-stamped');
      this.onStamp?.(c.req);
    }
    if (c.t >= this.duration - LevelCards.FADE) c.el.classList.add('kqp-out');
    if (c.t >= this.duration) {
      c.el.remove();
      this.current = null;
    }
  }

  /** The player sent the card away (a tap on touch): it fades out now; a stamp still to come is skipped. */
  dismiss(): void {
    const c = this.current;
    if (!c) return;
    this.stamped = true;
    c.t = dismissedClock(c.t, this.duration);
  }

  clear(): void {
    this.queued.length = 0;
    this.current?.el.remove();
    this.current = null;
  }

  private build(req: LevelCardRequest, reduced: boolean, rows: MergedSkillRow[] = []): HTMLElement {
    const n = req.gained;
    const extra: string[] = [];
    if (charmSlots(req.level) > charmSlots(req.level - n)) extra.push('Ein zweiter Platz für ein Amulett.');
    return h(
      `div.kqp-card${reduced ? '.kqp-reduced' : ''}`,
      { 'data-testid': 'level-card', dataset: { level: String(req.level), skills: String(rows.length) }, role: 'status', 'aria-label': `Stufe ${req.level} erreicht` },
      [
        h('div.kqp-card-medal', svg(MEDAL(roman(req.level)))),
        h('div.kqp-card-body', [
          h('div.kqp-card-kicker', req.label ?? 'Erfahrung gesammelt'),
          h('div.kqp-card-title', `Stufe ${req.level} · ${n} Talentpunkt${n === 1 ? '' : 'e'}`),
          ...extra.map((x) => h('div.kqp-card-extra', x)),
          ...rows.map((r) =>
            h('div.kqp-card-skill', { 'data-testid': 'level-card-skill' }, [
              h('span.kqp-card-skill-kick', 'Freigeschaltet'),
              h('span.kqp-card-skill-name', `${r.name} ${r.tier}`.trim()),
              h('span.kqp-card-skill-desc', [r.key ? h('kbd', r.key) : null, r.desc]),
            ]),
          ),
        ]),
        h('div.kqp-card-stamp', 'Aufgestiegen'),
      ],
    );
  }
}
