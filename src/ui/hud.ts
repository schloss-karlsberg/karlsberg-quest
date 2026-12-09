import { t } from '../i18n';
import { EYE_SVG, h, svg } from './dom';
import { Waymark } from './waymark';
import { touchHoldPrompt, touchPromptCopy } from '../player/touchMap';

const PX_PER_DEG = 3.2;
/** Pixels kept free between the top-left column and the bottom-left zone (vitals). */
const ZONE_GAP = 18;
/** Subtitle lines on screen at once, and how long each stays before a newer line may push it out. */
const SUB_MAX = 3;
const SUB_MIN_MS = 1500;
/** Sound captions on screen at once: an era's sound bed starts three cues together; more than two
 * stacked up over the avatar (TASK-085). Further ones wait like any line. */
const SOUND_MAX = 2;

type SubtitleLine = {
  el: HTMLElement;
  /** speaker + text + fiction mark: two calls with the same key are the same line on screen */
  key: string;
  ms: number;
  shownAt: number;
  sound: boolean;
  ambient: boolean;
};

const MOUSE_SVG = `<svg viewBox="0 0 24 32" class="kq-ctp-mouse" aria-hidden="true"><rect x="3" y="2" width="18" height="28" rx="9" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 2v10M3 12h18" stroke="currentColor" stroke-width="1.4" fill="none"/><path d="M4 11V11a8 8 0 0 1 8-8v9z" fill="currentColor" opacity="0.85"/></svg>`;

export type HudDockArea = 'vitals' | 'boss' | 'feed';

type MapTarget = Readonly<{ x?: number; z?: number }>;

export function trackerHeight(vitalsTop: number, headerTop: number, zoom: number): number {
  return Math.max(0, Math.floor((vitalsTop - ZONE_GAP - headerTop) / zoom));
}

/** Fold secondary details before reserving the column for the active instruction. */
export function fitTrackerColumn(column: Pick<HTMLElement, 'classList' | 'clientHeight' | 'scrollHeight'>): void {
  column.classList.remove('kq-tl-tight', 'kq-tl-priority', 'kq-tl-lead-only', 'kq-tl-clipped');
  const overflows = () => column.scrollHeight > column.clientHeight + 1;
  if (overflows()) column.classList.add('kq-tl-tight');
  if (overflows()) column.classList.add('kq-tl-priority');
  if (overflows()) column.classList.add('kq-tl-lead-only');
  column.classList.toggle('kq-tl-clipped', overflows());
}

/** Retire a status immediately for reduced motion, or give it a short opacity fade. */
export function retireNotice(el: HTMLElement): void {
  if (el.hidden || document.documentElement.hasAttribute('data-kq-reduced-motion')) {
    el.remove();
    return;
  }
  el.setAttribute('aria-hidden', 'true');
  el.classList.add('kq-notice-out');
  // A modal can hide the dock during dismissal, which cancels the animation.
  window.setTimeout(() => el.remove(), 200);
}

/**
 * HUD slots. Each is a tiny API so feature systems never touch the DOM structure:
 *   compass (heading + markers), prompt, subtitles, threat, lantern oil, era label, stance, toasts.
 */
export class Hud {
  readonly el: HTMLElement;
  private readonly strip: HTMLElement;
  private readonly compass: HTMLElement;
  private readonly markers = new Map<string, HTMLElement>();
  private readonly promptEl: HTMLElement;
  private readonly subsEl: HTMLElement;
  private readonly subsShown: SubtitleLine[] = [];
  private readonly subsQueued: SubtitleLine[] = [];
  private readonly threatEl: HTMLElement;
  private readonly threatEdge: HTMLElement;
  private readonly oilEl: HTMLElement;
  private readonly oilFill: HTMLElement;
  private readonly eraEl: HTMLElement;
  private readonly statusEl: HTMLElement;
  private readonly stanceEl: HTMLElement;
  readonly noticeDock: HTMLElement;
  readonly questBannerDock: HTMLElement;
  private toastEl: HTMLElement | null = null;
  private readonly clickEl: HTMLElement;
  /** "⏸ Bullet-Time" chip while the simulation only advances by `kq.step` / `kq.pilot` (?manual). */
  private readonly bulletEl = h('div.kq-bullet-time.kq-hidden', { 'data-testid': 'bullet-time', title: 'Bullet-Time: das Spiel läuft nur über kq.pilot / kq.step weiter' }, '⏸ Bullet-Time');
  private bulletTime = false;
  /** The world waymark over the tracked objective (./waymark.ts; the quests system drives it). */
  readonly waymark = new Waymark();
  /** World coordinates behind the story and quest compass markers, for the minimap. */
  storyTarget: MapTarget | null = null;
  questLead: { target: Readonly<{ x: number; z: number; room?: string | null }> | null; destination?: Readonly<{ x: number; z: number }> | null; story?: MapTarget; label: string; tracker: boolean; shift: boolean; movingGroup?: boolean } | null = null;

  questSideGoals: { x: number; z: number; text: string }[] = [];

  get objectiveTarget(): Readonly<{ x: number; z: number }> | null {
    if (this.questLead) return this.questLead.target;
    const { x, z } = this.storyTarget ?? {};
    return x !== undefined && z !== undefined ? { x, z } : null;
  }

  /** Top-left column: era label, status, then feature lines (room, objective, gauges) — never overlapping. */
  private readonly tl: HTMLElement;
  /** Action-RPG docks (docs/ACTION-RPG.md §10): features put their own elements here. */
  private readonly docks: Record<HudDockArea, HTMLElement>;
  private heading = 0;
  /**
   * Reasons the screen is busy with action (a fight, a chase, being knocked down): centre cards
   * (level, skill unlock), tips and prompts wait until it calms down. Features set them.
   */
  private readonly action = new Map<string, number>();
  private calmClock = 0;

  private ambientHeld = false;
  private bannerVisible = false;

  /** Keep background captions clear while a quest banner uses their space. */
  questBannerVisible(visible: boolean): void {
    this.bannerVisible = visible;
    this.syncAmbientHold();
  }

  private syncAmbientHold(): void {
    const held = this.bannerVisible || this.acting('combat') || this.acting('reveal');
    if (held === this.ambientHeld) return;
    this.ambientHeld = held;
    if (held) for (const line of [...this.subsShown]) if (line.ambient) this.dropSubtitle(line, false);
    this.flushSubtitles();
  }

  /** Mark (or clear) an action reason; cleared ones keep the screen busy for `linger` seconds. */
  busy(reason: string, on: boolean, linger = 3): void {
    if (on) this.action.set(reason, Infinity);
    else if (this.action.get(reason) === Infinity) {
      // released without linger: off at once (not only at the next tick's prune)
      if (linger > 0) this.action.set(reason, this.calmClock + linger);
      else this.action.delete(reason);
    }
    // a reason that starts or ends changes the HUD mode now, not at the next fixed update
    this.applyMode();
    this.syncAmbientHold();
  }

  /** Advance the linger clock (seconds). */
  tickCalm(dt: number): void {
    this.calmClock += dt;
    const now = this.calmClock * 1000;
    for (const line of [...this.subsShown]) {
      if (now + 1e-6 >= line.shownAt + line.ms) this.dropSubtitle(line, false);
    }
    for (const [k, v] of this.action) if (v !== Infinity && v <= this.calmClock) this.action.delete(k);
    this.applyMode();
    this.syncAmbientHold();
    this.flushSubtitles();
  }

  /** Re-fit the zones (set once the observers exist). */
  private fit: (() => void) | null = null;
  /** Runs after each zone fit (the boss bar moved): the phone boss band measures again. */
  afterFit: (() => void) | null = null;
  private mode = '';

  /**
   * The HUD's mode for the zone CSS (`data-kq-mode` on `.kq-hud`): 'combat' while a fight is on
   * (or just ended) — the tracker shows only the tracked quest and its next goal; 'staged' while a
   * boss reveal or a climax plays — the tracker and the feed step back, edge markers go.
   */
  private applyMode(): void {
    const m = this.staged ? 'staged' : this.acting('combat') ? 'combat' : '';
    if (m === this.mode) return;
    this.mode = m;
    if (m) this.el.dataset.kqMode = m;
    else delete this.el.dataset.kqMode;
    this.fit?.();
  }

  /** Top edge (px) of the bottom-left zone: the vitals dock, or the oil gauge / stance below it. */
  private bottomLeftTop(): number {
    const H = window.innerHeight;
    let top = H - 122;
    const v = this.docks.vitals;
    if (v.childElementCount > 0) {
      const r = v.getBoundingClientRect();
      if (r.height > 0) top = Math.min(top, r.top);
    }
    if (!this.oilEl.classList.contains('kq-hidden')) {
      const r = this.oilEl.getBoundingClientRect();
      if (r.height > 0) top = Math.min(top, r.top);
    }
    return top;
  }

  /** One reason is on (or lingering): e.g. 'combat' while a fight is engaged. */
  acting(reason: string): boolean {
    const v = this.action.get(reason);
    // a reason released without linger is off at once (tickCalm only prunes the map)
    return v !== undefined && (v === Infinity || v > this.calmClock);
  }

  /**
   * Sound captions in the subtitle box now: lines without a speaker („[Diane und Bijou bellen]“).
   * Spoken subtitles do not count, so a card is not held back for a whole conversation (TASK-074).
   */
  get captionLines(): number {
    let n = 0;
    for (const line of this.subsShown) if (line.sound) n++;
    return n;
  }

  /** All lines in the subtitle box now, sound captions and spoken subtitles (TASK-085: toasts). */
  get subtitleLines(): number {
    return this.subsShown.length;
  }

  /** Something action-heavy is on (or just ended): keep the centre of the screen clear. */
  get inAction(): boolean {
    return this.action.size > 0;
  }

  /** A receipt fits beside regular combat. A chase, crossing or staged scene covers it. */
  get receiptBlocked(): boolean {
    for (const reason of this.action.keys()) {
      if (reason !== 'combat' && this.acting(reason)) return true;
    }
    return false;
  }

  /**
   * A boss reveal or a staged climax holds the screen (reasons 'reveal', 'stage', 'stage-…'):
   * edge markers (attacker arrows, sound arrows) keep out of the picture while it plays.
   */
  get staged(): boolean {
    for (const k of this.action.keys()) if ((k === 'reveal' || k === 'stage' || k.startsWith('stage-')) && this.acting(k)) return true;
    return false;
  }

  constructor() {
    this.strip = h('div.kq-compass-strip');
    // labels every 45°, ticks every 15°, three turns so the strip can scroll seamlessly
    const names = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'];
    const label = (k: string) => (k.length === 1 ? t(`hud.compass.${k}`) : k.split('').map((c) => t(`hud.compass.${c}`)).join(''));
    for (let deg = -360; deg <= 720; deg += 15) {
      const x = deg * PX_PER_DEG;
      const norm = ((deg % 360) + 360) % 360;
      if (norm % 45 === 0) {
        const k = names[norm / 45]!;
        const s = h('span', label(k));
        s.style.left = `${x}px`;
        if (k.length > 1) s.style.fontSize = '13px';
        this.strip.append(s);
      } else {
        const i = h('i.minor');
        i.style.left = `${x}px`;
        this.strip.append(i);
      }
    }
    // the strip scrolls inside a clip (the markers and their distance labels may hang below it)
    this.compass = h('div.kq-compass', [h('div.kq-compass-clip', this.strip), h('div.kq-compass-needle')]);
    this.promptEl = h('div.kq-prompt');
    this.subsEl = h('div.kq-subtitles', { 'aria-live': 'polite' });
    this.questBannerDock = h('div.kqq-layer', { 'data-layer': 'quests' });
    this.threatEl = h('div.kq-threat', { title: t('hud.threat') }, svg(EYE_SVG));
    this.threatEdge = h('div.kq-threat-edge');
    this.oilFill = h('div.kq-oil-fill');
    this.oilEl = h('div.kq-oil.kq-hidden', [h('div.kq-oil-gauge', this.oilFill), h('div.kq-oil-label', t('hud.oil'))]);
    this.eraEl = h('div.kq-era-label');
    this.statusEl = h('div.kq-status');
    this.stanceEl = h('div.kq-stance');
    this.noticeDock = h('div.kq-toasts');
    this.clickEl = h('div.kq-click-to-play.kq-hidden', { 'data-testid': 'click-to-look' }, [
      svg(MOUSE_SVG),
      h('div.kq-ctp-text', [h('b', t('hud.clickToPlay')), h('span', t('hud.clickToPlaySub'))]),
    ]);
    this.eraEl.style.order = '0';
    this.statusEl.style.order = '10';
    this.tl = h('div.kq-tl', { 'data-testid': 'hud-topleft' }, [this.eraEl, this.statusEl]);
    // features' panels below the column (skill cards) read its bottom edge from --kq-tl-bottom
    if (typeof ResizeObserver === 'function' && typeof document !== 'undefined') {
      new ResizeObserver(() => {
        const r = this.tl.getBoundingClientRect();
        if (r.height > 0) document.documentElement.style.setProperty('--kq-tl-bottom', `${Math.round(r.bottom)}px`);
      }).observe(this.tl);
    }
    this.docks = {
      vitals: h('div.kq-dock.kq-dock-vitals', { 'data-testid': 'hud-vitals' }),
      boss: h('div.kq-dock.kq-dock-boss', { 'data-testid': 'hud-boss' }),
      feed: h('div.kq-dock.kq-dock-feed', { 'data-testid': 'hud-feed' }),
    };
    // the top-left column (era, objective, quest tracker) must end above the vitals dock: its
    // limit follows the dock's top edge, with the active instruction kept ahead of other details
    if (typeof ResizeObserver === 'function' && typeof window !== 'undefined') {
      let queued = false;
      const fit = () => {
        if (queued) return;
        queued = true;
        requestAnimationFrame(() => {
          queued = false;
          fitNow();
        });
      };
      const fitNow = () => {
        // zones (round 6, docs/ACTION-RPG.md §10): the top-left column ends a gap above the
        // bottom-left zone (vitals, Bannlicht, abilities, level, quick slot — and the oil gauge
        // under them); too little room → the tracker goes compact (titles and the next goal),
        // with vertical padding yielding if the instruction needs more space
        const top = this.bottomLeftTop();
        // the phone dialogue card ends above this zone too (touch.css reads --kq-bl-top)
        document.documentElement.style.setProperty('--kq-bl-top', `${Math.round(top)}px`);
        const boss = this.docks.boss.getBoundingClientRect();
        const rootStyle = document.documentElement.style;
        rootStyle.setProperty('--kq-boss-bottom', `${Math.ceil(boss.bottom)}px`);
        // the phone's boss band: caption and notice share one slot under the bar, in its column
        if (boss.width > 0) {
          rootStyle.setProperty('--kq-boss-left', `${Math.floor(boss.left)}px`);
          rootStyle.setProperty('--kq-boss-right', `${Math.floor(window.innerWidth - boss.right)}px`);
        }
        const tlTop = this.tl.getBoundingClientRect().top || 12;
        const zoom = parseFloat(getComputedStyle(this.el).zoom) || 1;
        this.tl.style.maxHeight = `${trackerHeight(top, tlTop, zoom)}px`;
        fitTrackerColumn(this.tl);
        this.afterFit?.();
      };
      this.fit = fit;
      const ro = new ResizeObserver(fit);
      ro.observe(this.docks.boss);
      ro.observe(this.docks.vitals);
      ro.observe(this.tl);
      ro.observe(this.oilEl);
      new MutationObserver(fit).observe(this.tl, { childList: true, subtree: true });
      window.addEventListener('resize', fit);
    }
    this.el = h('div.kq-hud.kq-hidden', [
      this.threatEdge,
      this.waymark.el,
      this.docks.vitals,
      this.docks.boss,
      this.docks.feed,
      this.compass,
      this.threatEl,
      this.tl,
      h('div.kq-crosshair'),
      h('div.kq-caption-stack', [this.questBannerDock, this.subsEl]),
      this.promptEl,
      this.oilEl,
      this.stanceEl,
      this.noticeDock,
      this.clickEl,
      this.bulletEl,
    ]);
  }

  show(on: boolean): void {
    this.el.classList.toggle('kq-hidden', !on);
  }

  /** Heading in degrees clockwise from grid north. */
  setHeading(deg: number): void {
    this.heading = ((deg % 360) + 360) % 360;
    const w = this.compass.clientWidth || 460;
    this.strip.style.transform = `translateX(${w / 2 - this.heading * PX_PER_DEG}px)`;
    for (const [, m] of this.markers) this.placeMarker(m);
  }

  /**
   * A marker on the compass at a grid bearing (deg). Pass null to remove. `opts.dist` (metres)
   * prints the distance under it; `opts.edge` keeps it on the strip's edge (with an arrow) when it
   * is behind you, so the way to the tracked goal is always on screen. `opts.label` names it in
   * front of the distance („Gruppe · 45 m“). `opts.labelRow` gives it a second distance row.
   */
  setMarker(id: string, bearingDeg: number | null, color = '#e9c46a', opts: { dist?: number | null; edge?: boolean; label?: string; kind?: 'obj' | 'offer' | 'offer-main' | 'ready'; labelRow?: 2 } = {}): void {
    let m = this.markers.get(id);
    if (bearingDeg === null) {
      m?.remove();
      this.markers.delete(id);
      return;
    }
    const kind = opts.kind ? ` kqq-cm kqq-cm-${opts.kind}` : '';
    const row = opts.labelRow === 2 ? ' kq-compass-label-second' : '';
    const classes = `kq-compass-marker${kind}${row}`;
    if (!m) {
      m = h('div', { className: classes, dataset: { marker: id } });
      this.compass.append(m);
      this.markers.set(id, m);
    } else if (m.className !== classes) m.className = classes;
    m.style.borderColor = color;
    m.dataset.bearing = String(bearingDeg);
    if (opts.edge) m.dataset.edge = '1';
    else delete m.dataset.edge;
    const dt = typeof opts.dist === 'number' && opts.dist >= 6 ? (opts.dist < 1000 ? `${Math.round(opts.dist / (opts.dist < 100 ? 1 : 10)) * (opts.dist < 100 ? 1 : 10)} m` : `${(opts.dist / 1000).toFixed(1).replace('.', ',')} km`) : '';
    const text = opts.label ? (dt ? `${opts.label} · ${dt}` : opts.label) : dt;
    if (text) m.dataset.dist = text;
    else delete m.dataset.dist;
    this.placeMarker(m);
  }

  private placeMarker(m: HTMLElement): void {
    const b = Number(m.dataset.bearing);
    let d = b - this.heading;
    d = ((d + 540) % 360) - 180;
    const w = this.compass.clientWidth || 460;
    const half = w / 2 / PX_PER_DEG - 6;
    if (m.dataset.edge && Math.abs(d) > half) {
      // behind or beside you: it waits on the strip's edge and points the way round
      m.style.left = `${w / 2 + Math.sign(d) * half * PX_PER_DEG}px`;
      m.style.display = '';
      m.dataset.side = d < 0 ? 'l' : 'r';
      return;
    }
    delete m.dataset.side;
    m.style.left = `${w / 2 + d * PX_PER_DEG}px`;
    m.style.display = !m.dataset.edge && Math.abs(d) > 70 ? 'none' : '';
  }

  /**
   * Bottom prompt, e.g. prompt('E', 'Lauschen'). Null hides it. Several features can hold a prompt
   * at once (`owner`, e.g. the story's "Q – Zeitwechsel" and the Chronik's "E – Untersuchen"): the
   * most recently set one is shown, and clearing yours reveals the one below instead of hiding all.
   */
  prompt(key: string | null, text?: string, owner = '_', opts: { low?: boolean; objective?: boolean; fight?: boolean } = {}): void {
    this.prompts.delete(owner);
    if (key || text) this.prompts.set(owner, { key, text: text ?? '', low: !!opts.low, objective: !!opts.objective, fight: !!opts.fight });
    this.renderPrompt();
  }

  /** Scene owners can hide all prompts while their input takes precedence. */
  blockPrompts(reason: string, blocked: boolean): void {
    if (blocked) this.promptBlocks.add(reason);
    else this.promptBlocks.delete(reason);
    this.renderPrompt();
  }

  private renderPrompt(): void {
    // A low-priority prompt such as opening the spring hub yields to a nearby interaction.
    const all = this.promptBlocks.size ? [] : [...this.prompts.entries()];
    // The return anchor takes precedence, followed by other objectives, talk and hints.
    const topEntry = all.find(([owner]) => owner === 'shift-anchor') ??
      all.filter(([, p]) => p.objective).pop() ?? all.find(([owner]) => owner === 'npc') ??
      all.filter(([, p]) => !p.low).pop() ?? all.pop();
    const previous = this.promptTop;
    this.promptTop = topEntry?.[0] ?? null;
    if (previous !== this.promptTop) this.setPromptProgress(0);
    const top = topEntry?.[1];
    if (this.promptTop) this.promptEl.dataset.owner = this.promptTop;
    else delete this.promptEl.dataset.owner;
    this.onPrompt?.(top?.key ?? null, top ? top.text || null : null);
    if (!top) {
      if (this.promptBlocks.size) this.promptEl.replaceChildren();
      this.promptEl.classList.remove('show');
      return;
    }
    // On touch the icon and name identify the control that answers this prompt.
    const control = top.key && this.touchIcon?.(top.key);
    const cap = this.touchIcon
      ? (control ? h('span.kq-touch-key', { 'aria-hidden': 'true' }, svg(control.svg)) : null)
      : (top.key ? h('kbd', top.key) : null);
    const holdCopy = control ? touchHoldPrompt(top.text, control.name) : null;
    const name = control && !holdCopy && !top.text.toLocaleLowerCase('de').includes(control.name.toLocaleLowerCase('de'))
      ? h('strong.kq-touch-name', `${control.name} · `)
      : null;
    // Touch shows no key cap: words written to follow one start the line („Halten – Lauschen“).
    const copy = holdCopy ?? (this.touchIcon && !name ? touchPromptCopy(top.text) : top.text);
    this.promptEl.replaceChildren(...(cap ? [cap] : []), h('span.kq-prompt-copy', [name, copy]));
    // A prompt that teaches a fighting control stays readable in the fight it is for (styles.css).
    this.promptEl.classList.toggle('kq-prompt--fight', top.fight);
    this.promptEl.classList.add('show');
  }

  /** Touch mode: identify the answering controls and hide the pointer-lock chip. */
  setTouchIcons(fn: ((key: string) => { svg: string; name: string } | null) | null): void {
    this.touchIcon = fn;
    if (fn) this.clickEl.classList.add('kq-hidden');
    this.renderPrompt();
  }
  private touchIcon: ((key: string) => { svg: string; name: string } | null) | null = null;
  /** Called with the shown prompt's key and text (null: none) whenever it changes (touch buttons). */
  onPrompt: ((key: string | null, text: string | null) => void) | null = null;
  onPromptProgress: ((progress: number) => void) | null = null;

  /** A hold belongs to the prompt currently on screen. */
  promptProgress(owner: string, progress: number): void {
    if (owner === this.promptTop) this.setPromptProgress(progress);
  }

  private setPromptProgress(progress: number): void {
    const fraction = Math.min(1, Math.max(0, progress));
    this.promptEl.style.setProperty('--kq-hold-progress', `${fraction * 100}%`);
    this.onPromptProgress?.(fraction);
  }

  private readonly promptBlocks = new Set<string>();
  private readonly prompts = new Map<string, { key: string | null; text: string; low: boolean; objective: boolean; fight: boolean }>();
  private promptTop: string | null = null;

  objectivePrompt(): boolean {
    return this.promptTop !== null && this.prompts.get(this.promptTop)?.objective === true;
  }

  /** Owner of the prompt on screen (null: none): E belongs to it. */
  promptOwner(): string | null {
    return this.promptTop;
  }

  /** Whether this prompt is readable, including the combat rule that hides ordinary prompts. */
  promptVisible(owner: string): boolean {
    return this.promptTop === owner && !this.el.classList.contains('kq-hidden') &&
      (this.action.get('combat') !== Infinity || this.prompts.get(owner)?.fight === true);
  }

  /**
   * The prompt on screen now (null: none), from the prompt state: the element keeps its last text
   * after it hides, so reading the DOM reports a stale prompt (bullet-time pilot, playtest round 10).
   */
  promptShown(): { owner: string; key: string | null; text: string } | null {
    const top = this.promptTop ? this.prompts.get(this.promptTop) : undefined;
    return top && this.promptTop ? { owner: this.promptTop, key: top.key, text: top.text } : null;
  }

  /** Is only a low prompt (or none) on screen? A feature may then show its own. */
  promptFree(): boolean {
    const top = this.promptTop ? this.prompts.get(this.promptTop) : undefined;
    return !top || top.low;
  }

  /** Background audio cues share the subtitle queue and yield to combat and quest banners. */
  ambientCaption(text: string, ms: number, fiction = false): () => void {
    return this.subtitle(null, text, ms, fiction, false, true);
  }

  /**
   * Show a subtitle line; returns a function that removes it early. The box holds SUB_MAX lines.
   * When it is full, the oldest line gives way only once it has been up for SUB_MIN_MS; until then
   * new lines wait in order, so a sound caption followed by a burst of dialogue stays readable and
   * no line is lost (TASK-073). A line's own time starts when it appears.
   * The same line (speaker, text, fiction mark) is never on screen or in the queue twice: a repeat
   * that arrives while it is still up keeps the one line and extends its time instead (TASK-093:
   * „[Glas klirrt leise, vorn]“ stood twice in the box).
   */
  subtitle(speaker: string | null, text: string, ms = 4000, fiction = false, inViewfinder = false, ambient = false): () => void {
    const key = `${speaker ?? ''}\u0000${text}\u0000${fiction ? 1 : 0}`;
    const queued = this.subsQueued.find((l) => l.key === key);
    if (queued) {
      queued.ms = Math.max(queued.ms, ms);
      return () => this.dropSubtitle(queued);
    }
    const shown = this.subsShown.find((l) => l.key === key);
    if (shown) {
      const elapsed = this.calmClock * 1000 - shown.shownAt;
      shown.ms = Math.max(shown.ms, elapsed + ms);
      return () => this.dropSubtitle(shown);
    }
    const line: SubtitleLine = {
      // a sound caption („[Hitze …]“) is marked: the phone boss band folds older ones away (touch.css)
      el: h(inViewfinder ? 'div.kq-finder-caption' : speaker === null ? 'div.kq-sub-sound' : 'div', h('span.line', [speaker ? h('span.who', speaker) : null, speaker ? ' · ' : null, text, fiction ? h('span.fiction', ' (Fiktion)') : null])),
      key,
      ms,
      shownAt: 0,
      sound: speaker === null,
      ambient,
    };
    if (ambient && this.ambientHeld) {
      // Keep the most recent background cues while the fight or banner owns the HUD.
      const queued = this.subsQueued.filter((l) => l.ambient);
      if (queued.length >= SOUND_MAX) this.dropSubtitle(queued[0]!);
    }
    this.subsQueued.push(line);
    this.flushSubtitles();
    return () => this.dropSubtitle(line);
  }

  /** Move queued lines into the box while there is a free slot or a line that had its minimum time. */
  private flushSubtitles(): void {
    while (this.subsQueued.length) {
      const now = this.calmClock * 1000;
      const index = this.ambientHeld ? this.subsQueued.findIndex((line) => !line.ambient) : 0;
      if (index < 0) return;
      const next = this.subsQueued[index]!;
      // At the sound limit, rotate the oldest sound caption even when the whole box is full.
      const outgoing = next.sound && this.captionLines >= SOUND_MAX
        ? this.subsShown.find((line) => line.sound)
        : this.subsShown.length >= SUB_MAX ? this.subsShown[0] : undefined;
      if (outgoing) {
        if (now + 1e-6 < outgoing.shownAt + SUB_MIN_MS) return;
        this.dropSubtitle(outgoing, false);
      }
      this.subsQueued.splice(index, 1);
      const line = next;
      line.shownAt = now;
      this.subsShown.push(line);
      this.subsEl.append(line.el);
    }
  }

  private dropSubtitle(line: SubtitleLine, flush = true): void {
    const queued = this.subsQueued.indexOf(line);
    if (queued >= 0) {
      this.subsQueued.splice(queued, 1);
      return;
    }
    const shown = this.subsShown.indexOf(line);
    if (shown < 0) return;
    this.subsShown.splice(shown, 1);
    line.el.remove();
    if (flush && this.subsQueued.length) this.flushSubtitles();
  }

  setSubtitleSize(size: 's' | 'm' | 'l' | 'xl'): void {
    const px = { s: 18, m: 22, l: 28, xl: 36 }[size] ?? 22;
    document.documentElement.style.setProperty('--sub-size', `${px}px`);
    document.documentElement.style.setProperty('--sub-scale', String(px / 22));
  }

  /**
   * 0..1 threat; the eye opens, the screen edge reddens above 0.6. `eye: false` keeps the small
   * top-centre eye shut while a feature shows its own (the hunt's patrol meter).
   */
  setThreat(level: number, eye = true): void {
    const v = Math.max(0, Math.min(1, level));
    this.threatEl.style.opacity = v < 0.02 || !eye ? '0' : String(0.35 + 0.65 * v);
    const pupil = this.threatEl.querySelector('.pupil') as SVGCircleElement | null;
    pupil?.setAttribute('r', String(2 + 5 * v));
    this.threatEdge.style.opacity = String(Math.max(0, (v - 0.6) / 0.4));
  }

  /** Lantern oil gauge; `oil` null hides it. */
  setLantern(oil: number | null, lit = false): void {
    if (oil === null) {
      this.oilEl.classList.add('kq-hidden');
      return;
    }
    this.oilEl.classList.remove('kq-hidden');
    this.oilEl.classList.toggle('unlit', !lit);
    this.oilFill.style.height = `${Math.round(Math.max(0, Math.min(1, oil)) * 100)}%`;
  }

  /**
   * Put a feature's element into the top-left column (below the era label and the status line).
   * `order`: 20 room name, 30 objective, 40 story gauges; elements that should take no room while
   * hidden collapse via CSS (`display: none`).
   */
  stack(el: HTMLElement, order: number): void {
    el.style.order = String(order);
    this.tl.append(el);
  }

  /**
   * Put a feature's element into a dock (docs/ACTION-RPG.md §10). Elements stack by `order` and
   * never overlap; a hidden element (`display: none`) takes no room.
   * - `vitals` (bottom-left, above the lantern oil): combat's Lebenskraft / Atem (10), Bannlicht
   *   charges (20), progression's level + XP bar (30) and quick-use slot (40).
   * - `boss` (top centre, under the threat eye): combat's boss bar.
   * - `feed` (right edge, under the toasts): progression's pickup feed ("+ Kräuterbalsam"), quests'
   *   objective ticks.
   */
  dock(area: HudDockArea, el: HTMLElement, order = 0): void {
    el.style.order = String(order);
    this.docks[area].append(el);
  }

  setEraLabel(text: string): void {
    this.eraEl.textContent = text;
  }

  /** Small italic status line under the era label (scan mode, map). */
  setStatus(text: string): void {
    this.statusEl.textContent = text;
  }

  setStance(text: string): void {
    this.stanceEl.textContent = text;
  }

  /** Render the toast that owns the card director's slot. */
  showToast(text: string, kind?: 'receipt'): void {
    this.toastEl = h('div.kq-toast.kq-notice', { role: 'status' }, text);
    if (kind) this.toastEl.classList.add('kq-toast-receipt');
    this.noticeDock.append(this.toastEl);
  }

  holdToast(held: boolean): void {
    if (this.toastEl) this.toastEl.hidden = held;
  }

  closeToast(): void {
    if (this.toastEl) retireNotice(this.toastEl);
    this.toastEl = null;
  }

  showClickToPlay(on: boolean): void {
    // in bullet time the pilot looks without pointer lock: no "click into the picture" chip
    this.clickEl.classList.toggle('kq-hidden', !on || this.bulletTime || this.touchIcon !== null);
  }

  /** Show the bullet-time chip (?manual / `kq.pilot.bulletTime()`); it takes the pointer-lock chip's place. */
  setBulletTime(on: boolean): void {
    this.bulletTime = on;
    this.bulletEl.classList.toggle('kq-hidden', !on);
    if (on) this.clickEl.classList.add('kq-hidden');
  }
}
