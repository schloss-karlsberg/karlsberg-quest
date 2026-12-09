/**
 * The patrol alert meter (round 21 hand play: "the draining eye is only the edge vignette and the
 * Hund arrow, it does not read as still watching"). A chip in the HUD's boss dock: an eye that
 * opens and closes, a bar and a word. It reads the patrol state the simulation already has
 * (`PackSim.state`, `warningLeft`, `settleLeft`) and changes no rule:
 *
 * - hidden while the pack is calm and settled;
 * - „Schnüffelt · still“: a nose and the time until the sniff ends;
 * - „Knurren · 3“: a growl, the bar runs out with the three-second warning window;
 * - „Wittert“: noticed without a warning (a wary patrol, a hound going to look);
 * - „Warten“: calmed down, the eye closes and the bar drains over the six-second settle;
 * - „Weiter“: the eye is shut (lashes), shown for a moment after the settle, then the chip goes;
 * - „Sucht“ / „Hetzt!“: searching and chasing.
 *
 * It shares the court chip's classes (`kq-court-meter`, `kq-court-off`), so it takes the court
 * chip's tested place in every layout (top centre; above the bottom edge on phones). The first
 * warning of a session also returns `teach`, and the hunt shows the reaction once as a caption.
 */
import '../court/court.css';
import './meter.css';
import { t } from '../../i18n';
import { type ActionLabelInput, actionLabel } from '../../ui/actionLabel';
import { type PackMode, type PackState, PATROL_WARNING_SECONDS } from './sim';

export type HuntCue = 'hidden' | 'sniff' | 'growl' | 'watch' | 'settle' | 'clear' | 'search' | 'chase';

/** What the meter reads from a running pack (`PackSim` fits). */
export interface PatrolReading {
  mode: PackMode;
  state: PackState;
  /** Share of the growl's warning window still to run (1 → 0; 0 = no warning running). */
  warningLeft: number;
  sniffLeft?: number;
  warningCrouch?: boolean;
  /** Share of the settle after a calmed growl still to run (1 → 0). */
  settleLeft: number;
  /** The sim's 0..1 HUD alert. */
  alert: number;
  /** Sim time (s): the „Weiter“ moment is timed in game time, also with frames on request. */
  time: number;
  caught: unknown;
}

export interface MeterView {
  cue: HuntCue;
  /** 0 shut … 1 wide open. */
  eye: number;
  /** Bar fill 0..1. */
  bar: number;
  label: string;
  /** Growl and chase pulse, never with reduced motion or reduced flash. */
  pulse: boolean;
  /** The first warning of the session: show how to answer it, once. */
  teach: boolean;
}

/** Seconds the shut eye („Weiter“) stays up after the settle or a search ended. */
export const CLEAR_SECONDS = 1.5;

export const HIDDEN_METER: MeterView = { cue: 'hidden', eye: 0, bar: 0, label: '', pulse: false, teach: false };

/** The meter's memory between frames. */
export class MeterMemory {
  last: HuntCue = 'hidden';
  /** Sim time until which „Weiter“ shows (−1 = none). */
  clearUntil = -1;
  /** The once-per-session growl hint was given. */
  taught = false;
  /** The pack the memory belongs to: a new pack starts without the old one's „Weiter“ moment. */
  source: unknown = null;
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/** The cue of a reading, without the „Weiter“ moment. */
function liveCue(r: PatrolReading): HuntCue {
  if (r.state === 'chasing') return 'chase';
  if (r.state === 'searching') return 'search';
  if (r.state === 'suspicious') return r.warningLeft > 0 ? 'growl' : 'watch';
  if (r.settleLeft > 0) return 'settle';
  return (r.sniffLeft ?? 0) > 0 ? 'sniff' : 'hidden';
}

/**
 * What the meter shows for `r` (null: no pack). Only `mode: 'patrol'` packs (the sneaks) show it;
 * drives, par force chases and staged packs have their own cues.
 */
export function huntMeterView(r: PatrolReading | null, mem: MeterMemory, o: { reducedMotion: boolean; reducedFlash: boolean; staged?: boolean }): MeterView {
  if (!r || r.mode !== 'patrol' || r.caught) {
    mem.last = 'hidden';
    mem.clearUntil = -1;
    return HIDDEN_METER;
  }
  if (mem.source !== r) {
    // a new pack (a retry, the next patrol): its clock starts at 0, the last pack's cue is gone
    mem.source = r;
    mem.last = 'hidden';
    mem.clearUntil = -1;
  }
  let cue = liveCue(r);
  if (cue === 'hidden') {
    if (mem.last !== 'hidden' && mem.last !== 'clear') mem.clearUntil = r.time + CLEAR_SECONDS;
    if (mem.clearUntil >= 0 && r.time < mem.clearUntil) cue = 'clear';
    else mem.clearUntil = -1;
  } else mem.clearUntil = -1;
  // not behind a staged screen: the hint would come up over a reveal and be spent there
  const teach = cue === 'growl' && mem.last !== 'growl' && !mem.taught && !o.staged;
  if (teach) mem.taught = true;
  mem.last = cue;
  if (cue === 'hidden' || o.staged) return { ...HIDDEN_METER, teach };
  const pulse = (cue === 'growl' || cue === 'chase') && !o.reducedMotion && !o.reducedFlash;
  switch (cue) {
    case 'sniff':
      return { cue, eye: 0, bar: clamp01(r.sniffLeft ?? 0), label: t('hunt.meter.sniff'), pulse, teach };
    case 'growl': {
      const seconds = Math.max(1, Math.ceil(r.warningLeft * PATROL_WARNING_SECONDS - 1e-6));
      return { cue, eye: 1, bar: clamp01(r.warningLeft), label: t(r.warningCrouch ? 'hunt.meter.growl.crouch' : 'hunt.meter.growl', { s: seconds }), pulse, teach };
    }
    case 'watch':
      return { cue, eye: 0.8, bar: clamp01(r.alert), label: t('hunt.meter.watch'), pulse, teach };
    case 'settle':
      return { cue, eye: clamp01(r.settleLeft), bar: clamp01(r.settleLeft), label: t('hunt.meter.settle'), pulse, teach };
    case 'clear':
      return { cue, eye: 0, bar: 0, label: t('hunt.meter.clear'), pulse, teach };
    case 'search':
      return { cue, eye: 0.8, bar: clamp01(r.alert), label: t('hunt.meter.search'), pulse, teach };
    default:
      return { cue, eye: 1, bar: 1, label: t('hunt.meter.chase'), pulse, teach };
  }
}

/**
 * The once-only answer to the first growl, with the controls of the device in use. A lit lantern is
 * a beacon: standing still or crouching beside it does not hide the player (the sim's freeze needs
 * the lantern out), so with the lantern lit putting it out comes first. With the lantern out it is
 * left out.
 */
export function growlHintText(input: ActionLabelInput, lanternLit: boolean, crouched = false): string {
  if (!lanternLit && crouched) return t('hunt.meter.hint.crouched');
  if (input.touchMode) return t(lanternLit ? 'hunt.meter.hint.lit.touch' : 'hunt.meter.hint.touch');
  const crouch = actionLabel(input, 'crouch', 0, 'KeyC');
  return lanternLit
    ? t('hunt.meter.hint.lit', { crouch, lantern: actionLabel(input, 'lantern', 0, 'KeyL') })
    : t('hunt.meter.hint', { crouch });
}

const CUE_COLOR: Record<Exclude<HuntCue, 'hidden'>, string> = {
  sniff: '#e3b964',
  growl: '#e3b964',
  watch: '#e3b964',
  settle: '#d9c89c',
  clear: '#b8c6a2',
  search: '#e8873a',
  chase: '#e0602a',
};

/** Eye outline with the lids `o` open (0 shut … 1 open), in the 46 × 26 box of the HUD eye. */
export function eyePath(o: number): string {
  const up = (13 - 10 * o).toFixed(1);
  const lo = (13 + 10 * o).toFixed(1);
  return `M2 13C9 ${up} 37 ${up} 44 13C37 ${lo} 9 ${lo} 2 13Z`;
}

const EYE_MARKUP = `<svg viewBox="0 0 46 26" aria-hidden="true">
<defs><clipPath id="kq-hunt-eye-clip"><path class="kq-hunt-eye-clip" d="${eyePath(1)}"/></clipPath></defs>
<circle class="kq-hunt-pupil" cx="23" cy="13" r="6.5" clip-path="url(#kq-hunt-eye-clip)"/>
<path class="kq-hunt-lids" d="${eyePath(1)}" fill="none" stroke-width="2.2" stroke-linejoin="round"/>
<path class="kq-hunt-nose" d="M12 7Q23 3 34 7Q34 13 23 17Q12 13 12 7ZM23 17v4" fill="none" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>
<path class="kq-hunt-lashes" d="M12 15.5l-2 4M23 16.5v4.5M34 15.5l2 4" fill="none" stroke-width="2" stroke-linecap="round"/>
</svg>`;

/** The chip in the boss dock. `render` writes only what changed. */
export class HuntAlertMeter {
  readonly el: HTMLElement;
  private readonly lids: SVGPathElement | null;
  private readonly clip: SVGPathElement | null;
  private readonly pupil: SVGCircleElement | null;
  private readonly lashes: SVGPathElement | null;
  private readonly fill: HTMLElement;
  private readonly label: HTMLElement;
  private shown: { cue: HuntCue; eye: number; bar: number; label: string; pulse: boolean } = { cue: 'hidden', eye: -1, bar: -1, label: '', pulse: false };

  constructor() {
    this.el = document.createElement('div');
    this.el.className = 'kq-court-meter kq-hunt-meter kq-court-off';
    this.el.dataset.testid = 'hunt-meter';
    this.el.dataset.cue = 'hidden';
    this.el.setAttribute('role', 'status');
    this.el.title = t('hunt.meter.title');
    const eye = document.createElement('div');
    eye.className = 'kq-court-eye kq-hunt-eye';
    eye.innerHTML = EYE_MARKUP;
    const bar = document.createElement('div');
    bar.className = 'kq-court-bar';
    this.fill = document.createElement('div');
    this.fill.className = 'kq-court-fill';
    bar.append(this.fill);
    this.label = document.createElement('div');
    this.label.className = 'kq-court-label';
    this.el.append(eye, bar, this.label);
    this.lids = eye.querySelector('.kq-hunt-lids');
    this.clip = eye.querySelector('.kq-hunt-eye-clip');
    this.pupil = eye.querySelector('.kq-hunt-pupil');
    this.lashes = eye.querySelector('.kq-hunt-lashes');
  }

  get visible(): boolean {
    return this.shown.cue !== 'hidden';
  }

  render(v: MeterView): void {
    const s = this.shown;
    if (v.cue !== s.cue) {
      s.cue = v.cue;
      this.el.classList.toggle('kq-court-off', v.cue === 'hidden');
      this.el.dataset.cue = v.cue;
      if (v.cue !== 'hidden') this.el.style.setProperty('--kq-court-col', CUE_COLOR[v.cue]);
    }
    if (v.cue === 'hidden') return;
    const eye = Math.round(v.eye * 50) / 50;
    if (eye !== s.eye) {
      s.eye = eye;
      const d = eyePath(eye);
      this.lids?.setAttribute('d', d);
      this.clip?.setAttribute('d', d);
      this.el.dataset.eye = eye.toFixed(2);
      this.pupil?.setAttribute('visibility', eye < 0.08 ? 'hidden' : 'visible');
      this.lashes?.setAttribute('visibility', eye < 0.08 ? 'visible' : 'hidden');
    }
    const bar = Math.round(v.bar * 100);
    if (bar !== s.bar) {
      s.bar = bar;
      this.fill.style.width = `${bar}%`;
    }
    if (v.label !== s.label) {
      s.label = v.label;
      this.label.textContent = v.label;
    }
    if (v.pulse !== s.pulse) {
      s.pulse = v.pulse;
      this.el.toggleAttribute('data-pulse', v.pulse);
    }
  }

  dispose(): void {
    this.el.remove();
  }
}
