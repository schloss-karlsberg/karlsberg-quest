import './touch.css';
import type { EventBus } from '../core/events';
import type { SettingsStore } from '../core/save';
import { addStrings, t } from '../i18n';
import type { Action, Input } from '../player/input';
import { TOUCH_BUTTON_ACTIONS, TOUCH_SETTINGS, type TouchSetting, type TouchStage, diffHeld, isTouchSetting, lookDelta, crouchButtonMode, rotateWanted, stickToMove, touchActive, touchPromptCopy, touchPromptIcon, touchPromptName, withheldButtons } from '../player/touchMap';
import { h, svg } from './dom';
import type { Hud } from './hud';
import { PointerTap } from './pointerTap';
import { addSettingsRows } from './settings';
import { TOUCH_ICONS } from './touchIcons';

declare module '../core/save' {
  interface Settings {
    /** "Touch-Steuerung": Auto (coarse pointer or a touch seen), An, Aus (src/ui/touch.ts). */
    touchControls?: TouchSetting;
  }
}

addStrings('de', {
  'touch.setting': 'Touch-Steuerung',
  'touch.setting.auto': 'Auto',
  'touch.setting.on': 'An',
  'touch.setting.off': 'Aus',
  'touch.setting.help': 'Zum Gehen den Bewegungsregler schieben, zum Umsehen über das Bild wischen. Auf Handys und Tablets ist die Touch-Steuerung automatisch an. Sie schaltet sich auch ein, sobald du den Bildschirm berührst.',
  'touch.attack': 'Hieb (halten: Wuchthieb)',
  'touch.dodge': 'Ausweichen',
  'touch.up': 'Steigen',
  'touch.down': 'Sinken',
  'touch.crouch': 'Ducken (Schleichen)',
  'touch.prone': 'Hinlegen',
  'touch.lantern': 'Laterne',
  'touch.bannlicht': 'Bannlicht',
  'touch.lock': 'Ziel erfassen',
  'touch.balm': 'Balsam',
  'touch.interact': 'Aktion (halten: lauschen)',
  'touch.interact.short': 'Aktion',
  'touch.shift': 'Epoche wechseln (halten: zur Quelle im Heute)',
  'touch.fly': 'Geisterblick',
  'touch.land': 'Landen',
  'touch.survey': 'Erkunden',
  'touch.measure': 'Messen',
  'touch.xray': 'Röntgenblick',
  'touch.plans': 'Planblatt',
  'touch.map': 'Karte',
  'touch.pause': 'Pause',
  'touch.photo': 'Fotomodus',
  'touch.throw': 'Kastanie werfen (halten: zielen)',
  'touch.shutter': 'Auslöser: Foto machen',
  'touch.relief': 'Relief',
  'touch.relief.0': 'Aus',
  'touch.relief.1': 'Schummerung',
  'touch.relief.2': 'Lokales Relief',
  'touch.relief.3': 'VAT',
  'touch.zoom.in': 'Näher',
  'touch.zoom.out': 'Weiter weg',
  'touch.cameraMode': 'Kamera wechseln',
  'touch.inventory': 'Ausrüstung und Talente',
  'touch.journal': 'Aufgabenbuch',
  'touch.survey.back': 'Zurück',
  'touch.skill1': 'Ausfall',
  'touch.skill2': 'Erdstoß',
  'touch.skill3': 'Wirbel',
  'touch.stick': 'Bewegen',
  'touch.stick.hint': 'Hier ziehen: gehen',
  'touch.look': 'Umsehen',
  'touch.rotate': 'Bitte das Gerät quer halten.',
  'touch.rotate.sub': 'Karlsberg Quest spielt sich im Querformat.',
});

/** A phone turning from upright to sideways, with a curved arrow (drawn for this project). */
const ROTATE_SVG = `<svg viewBox="0 0 96 96" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
<g class="kq-rotate-phone"><rect x="34" y="18" width="28" height="50" rx="5"/><path d="M44 23h8"/><circle cx="48" cy="61" r="2"/></g>
<path class="kq-rotate-arrow" d="M18 46a30 30 0 0 1 24-29"/><path class="kq-rotate-arrow" d="M36 12l6 5-5 6"/>
<path class="kq-rotate-arrow" d="M78 50a30 30 0 0 1-24 29"/><path class="kq-rotate-arrow" d="M60 84l-6-5 5-6"/>
</svg>`;

/**
 * After a touch button's pointerup the browser still sends a click to whatever lies under the
 * finger by then. A button that opens a page (Pause, Karte) put that page's × or a menu
 * entry under the finger, and the click closed it again at once. Swallow that one click.
 */
function swallowNextClick(from: HTMLElement, up: PointerEvent): void {
  const stop = (e: MouseEvent) => {
    if (e.detail === 0 || Math.hypot(e.clientX - up.clientX, e.clientY - up.clientY) > 12) return;
    window.removeEventListener('click', stop, true);
    clearTimeout(timer);
    if (from.contains(e.target as Node)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  const timer = window.setTimeout(() => window.removeEventListener('click', stop, true), 600);
  window.addEventListener('click', stop, true);
}

let touchForms = 0;
addSettingsRows((settings) => {
  const cur = isTouchSetting(settings.state.touchControls) ? settings.state.touchControls : 'auto';
  const group = h('div.radios', { role: 'radiogroup', 'aria-label': t('touch.setting'), 'data-testid': 'set-touch' });
  const name = `kq-touch-${++touchForms}`;
  for (const v of TOUCH_SETTINGS) {
    group.append(
      h('label', [
        h('input', { type: 'radio', name, value: v, checked: cur === v, onchange: () => settings.update((d) => (d.touchControls = v), 'touchControls') }),
        ` ${t(`touch.setting.${v}`)}`,
      ]),
    );
  }
  return [[t('touch.setting'), group, 'controls', t('touch.setting.help')]];
});

export interface TouchDeps {
  input: Input;
  settings: SettingsStore;
  hud: Hud;
  events: EventBus;
  /** Where the overlay goes (ui.root). */
  root: HTMLElement;
  openPause(): void;
  openJournal?(): void;
  onRotate?(on: boolean): void;
  dismissNoticeAt(x: number, y: number): void;
  canFly(): boolean;
  flying(): boolean;
  measuring(): boolean;
  /** Ability n (1 Ausfall, 2 Erdstoß, 3 Wirbel) learnt? Its button hides until then. Absent: always shown. */
  skillUnlocked?(n: 1 | 2 | 3): boolean;
  /** The guided tour's stage: which buttons it still keeps back (`withheldButtons`). Absent: none. */
  stage?(): Omit<TouchStage, 'photoOpen' | 'groupOffer'>;
  /** The player's stance ('stand' | 'crouch' | 'prone'): the crouch button's state after a load. */
  stance?(): string;
  /** Chestnuts in the pack: the throw button shows only while there are some. Absent: hidden until `forage:nuts`. */
  nuts?(): number;
}

interface Btn {
  el: HTMLButtonElement;
  actions: Action[];
}

/**
 * On-screen touch controls (phase 1, docs/PERF-MOBILE-RESEARCH.md §B):
 *  - left part: a floating stick (W/A/S/D, push to the rim to sprint)
 *  - right part: drag to look (`Input.addLook`)
 *  - thumb arc: Hieb (hold = Wuchthieb), Ausweichen, Bannlicht, Ziel, Balsam, abilities
 *  - context: Interagieren with the prompt's text (hold = Lauschen), Epoche (hold = zurück)
 *  - top: phone and Pause, with a separate survey button below
 * Buttons press binding-independent virtual actions (`Input.press`), so features read them like keys.
 */
export class TouchControls {
  readonly el: HTMLElement;
  private readonly stick: HTMLElement;
  /** The resting hint for the stick, until the stick first moves the player. */
  private readonly stickGhost: HTMLElement;
  private readonly knob: HTMLElement;
  private readonly interactBtn: Btn;
  private readonly interactText: HTMLElement;
  private readonly flyBtn: Btn;
  /** Crouch toggle on foot, hold to sink while flying (C on the keyboard). */
  private readonly crouchBtn: Btn;
  private readonly proneBtn: HTMLButtonElement;
  private stance = 'stand';
  private readonly dodgeBtn: Btn;
  private readonly surveyBtn: HTMLButtonElement;
  private readonly surveyPop: HTMLElement;
  private readonly surveyTools: HTMLElement;
  private readonly scanPop: HTMLElement;
  private readonly skillBtns: HTMLButtonElement[];
  private readonly attackBtn: HTMLButtonElement;
  /** Throw a chestnut: shown only with chestnuts in the pack, with their count. */
  private readonly nutBtn: HTMLButtonElement;
  private readonly nutCount: HTMLElement;
  private readonly rotateEl: HTMLElement;
  private titleEl: HTMLElement | null = null;
  /** Touch UI wanted (setting / device). */
  private wanted = false;
  /** Gameplay running without a modal (boot decides). */
  private playing = false;
  private rotated = false;
  private touchSeen = false;
  private photoOpen = false;
  private groupOffer = false;
  private withheld = '';
  private readonly coarse: boolean;
  private stickId: number | null = null;
  private stickOrigin = { x: 0, y: 0 };
  private held: Action[] = [];
  private readonly looks = new Map<number, { x: number; y: number }>();
  private surfaceTap: PointerTap | null = null;
  /** The button held by each active pointer. */
  private readonly btnHeld = new Map<number, Btn>();
  private readonly tapContacts = new Map<HTMLElement, PointerTap>();
  /** Brief holds from keyboard or assistive technology activation. */
  private readonly btnTaps = new Map<Btn, number>();
  /** Called whenever the active state flips (boot: pointer lock, click-to-play chip). */
  onActiveChange: ((on: boolean) => void) | null = null;

  constructor(private readonly deps: TouchDeps) {
    this.coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
    const btn = (cls: string, icon: string, label: string, actions: Action[], text?: HTMLElement): Btn => {
      const el = h(`button.kq-t-btn.${cls}` as `button.${string}`, { type: 'button', 'aria-label': label, 'data-testid': `touch-${cls}` }, svg(icon), text ?? null);
      const b = { el, actions };
      this.wire(b);
      return b;
    };
    const I = TOUCH_ICONS;
    this.stick = h('div.kq-t-stick.kq-hidden', { 'aria-hidden': 'true' }, (this.knob = h('div.kq-t-knob')));
    // Where the stick is before the first touch (round thirteen R13-4: a new player saw only
    // „Wischen: Schauen“ and no stick): a faint ring with its words in the stick's half, gone once
    // the stick has moved the player.
    this.stickGhost = h('div.kq-t-stick-ghost', { 'aria-hidden': 'true', 'data-testid': 'touch-stick-ghost' }, [h('div.kq-t-knob'), h('span', t('touch.stick.hint'))]);
    this.interactText = h('span.kq-t-label', t('touch.interact.short'));
    this.interactBtn = btn('interact', I.interact, t('touch.interact'), ['listen'], this.interactText);
    this.interactBtn.el.append(h('i.kq-t-hold'));
    this.dodgeBtn = btn('dodge', I.dodge, t('touch.dodge'), ['dodge', 'up']);
    // 'crouch' toggles the stance on foot (the player ignores it while flying), 'down' sinks while
    // flying (nothing reads it on foot): the same pair as C
    this.crouchBtn = btn('crouch', I.crouch, t('touch.crouch'), TOUCH_BUTTON_ACTIONS.crouch);
    this.proneBtn = btn('prone', I.prone, t('touch.prone'), TOUCH_BUTTON_ACTIONS.prone).el;
    const shift = btn('shift', I.shift, t('touch.shift'), ['shift']);
    shift.el.append(h('i.kq-t-ring'));
    deps.events.on('group:find', ({ prompt }) => {
      shift.el.setAttribute('aria-label', t(prompt ? 'action.regroup.hold' : 'touch.shift'));
      this.groupOffer = prompt;
      this.syncStage();
    });
    const attack = btn('attack', I.attack, t('touch.attack'), ['attack', 'interact']);
    attack.el.append(h('i.kq-t-ring'));
    this.attackBtn = attack.el;
    this.surveyBtn = h('button.kq-t-btn.survey', {
      type: 'button', 'aria-label': t('touch.survey'), 'aria-expanded': 'false', 'aria-controls': 'touch-survey-pop', 'data-testid': 'touch-survey',
    }, svg(I.relief));
    const chip = (id: string, text: string) => h('button.kq-t-chip', { type: 'button', 'data-testid': `touch-${id}` }, text);
    const surveyAction = (id: string, label: string, action: Action): Btn => {
      const b = { el: chip(id, label), actions: [action] };
      this.tap(b.el, () => {
        this.deps.input.press(action, true);
        this.deps.input.press(action, false);
        if (document.activeElement === b.el) this.surveyBtn.focus();
        this.setSurveyMenu(null);
      });
      return b;
    };
    this.flyBtn = surveyAction('fly', t('touch.fly'), 'fly');
    const scanBtn = chip('relief', t('touch.relief'));
    this.scanPop = h('div.kq-t-survey-list.kq-hidden', { 'data-testid': 'touch-relief-pop' });
    for (const n of [1, 2, 3, 0] as const) {
      this.scanPop.append(surveyAction(`scan${n}`, t(`touch.relief.${n}`), `scan${n}`).el);
    }
    const scanBack = chip('relief-back', t('touch.survey.back'));
    this.scanPop.append(scanBack);
    this.tap(scanBack, () => {
      this.setSurveyMenu('tools');
      if (document.activeElement === scanBack) scanBtn.focus();
    });
    this.tap(scanBtn, () => {
      this.setSurveyMenu('relief');
      if (document.activeElement === scanBtn) this.scanPop.querySelector('button')?.focus();
    });
    const zoom = (direction: 'in' | 'out', delta: number) => {
      const el = chip(`zoom-${direction}`, t(`touch.zoom.${direction}`));
      this.tap(el, () => this.deps.input.addWheel(delta));
      return el;
    };
    const journal = chip('journal', t('touch.journal'));
    this.tap(journal, () => {
      this.setSurveyMenu(null);
      this.deps.openJournal?.();
    });
    this.surveyTools = h('div.kq-t-survey-list', [
      this.flyBtn.el, scanBtn, surveyAction('measure', t('touch.measure'), 'measure').el,
      surveyAction('xray', t('touch.xray'), 'xray').el, surveyAction('plans', t('touch.plans'), 'plans').el,
      surveyAction('map', t('touch.map'), 'map').el, journal,
      surveyAction('inventory', t('touch.inventory'), 'inventory').el,
      surveyAction('camera-mode', t('touch.cameraMode'), 'cameraMode').el,
      zoom('in', -1), zoom('out', 1),
    ]);
    this.surveyPop = h('div.kq-t-pop.kq-hidden', { id: 'touch-survey-pop', 'data-testid': 'touch-survey-pop' }, [this.surveyTools, this.scanPop]);
    this.surveyPop.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.tap(this.surveyBtn, () => this.setSurveyMenu(this.surveyPop.classList.contains('kq-hidden') ? 'tools' : null));
    this.nutCount = h('span.kq-t-num', { 'data-testid': 'touch-throw-count' }, '');
    this.nutBtn = btn('throw', I.throw, t('touch.throw'), ['throw'], this.nutCount).el;
    this.nutBtn.classList.add('kq-hidden');
    deps.events.on('forage:nuts', ({ count }) => this.setNuts(count));
    // a system points at a button for a moment (combat: Bannlicht while hits bounce, R13-10)
    deps.events.on('touch:cue', ({ button, ms }) => {
      const el = this.el.querySelector(`[data-testid="touch-${button}"]`);
      if (!el) return;
      el.classList.add('cue');
      setTimeout(() => el.classList.remove('cue'), ms);
    });
    const survey = h('div.kq-t-survey', [this.surveyBtn, this.surveyPop]);
    const pause = h('button.kq-t-btn.pause', { type: 'button', 'aria-label': t('touch.pause'), 'data-testid': 'touch-pause' }, svg(I.pause));
    this.tap(pause, () => {
      this.releaseAll();
      this.deps.openPause();
    });
    // the phone (photo mode): toggles like N; while it is up, the attack button is the shutter
    const photo = btn('photo', I.photo, t('touch.photo'), ['photo']);
    const top = h('div.kq-t-top', [photo.el, pause]);
    deps.events.on('photo:open', () => this.setPhoto(true, photo.el));
    deps.events.on('photo:close', () => this.setPhoto(false, photo.el));
    this.skillBtns = ([1, 2, 3] as const).map((n) => btn(`skill${n}`, I.skill, t(`touch.skill${n}`), [`skill${n}`], h('span.kq-t-num', String(n))).el);
    const skills = h('div.kq-t-skills', this.skillBtns);
    const lantern = btn('lantern', I.lantern, t('touch.lantern'), TOUCH_BUTTON_ACTIONS.lantern).el;
    lantern.classList.add('kq-hidden');
    deps.events.on('lantern:availability', ({ available }) => lantern.classList.toggle('kq-hidden', !available));
    const arc = h('div.kq-t-arc', [
      attack.el,
      this.dodgeBtn.el,
      btn('bannlicht', I.bannlicht, t('touch.bannlicht'), ['bannlicht']).el,
      btn('lock', I.lock, t('touch.lock'), ['lockOn']).el,
      btn('balm', I.balm, t('touch.balm'), ['quickUse']).el,
      shift.el,
      this.crouchBtn.el,
      this.proneBtn,
      lantern,
      this.nutBtn,
      this.interactBtn.el,
    ]);
    this.el = h('div.kq-touch.kq-hidden', { 'data-testid': 'touch' }, [this.stickGhost, this.stick, skills, arc, top, survey]);
    this.el.addEventListener('pointerdown', (e) => {
      if (this.surfaceTap?.id !== e.pointerId) this.surfaceTap = null;
    }, true);
    this.el.addEventListener('pointerdown', (e) => this.surfaceDown(e));
    this.el.addEventListener('pointermove', (e) => this.surfaceMove(e));
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) this.el.addEventListener(ev, (e) => this.surfaceUp(e));
    this.el.addEventListener('contextmenu', (e) => e.preventDefault());
    this.rotateEl = h('div.kq-rotate', { 'data-testid': 'rotate', role: 'alert' }, [
      h('div.kq-rotate-card', [
        h('div.kq-rotate-title', t('game.title')),
        h('div.kq-rotate-icon', svg(ROTATE_SVG)),
        h('p.kq-rotate-line', t('touch.rotate')),
        h('p.kq-rotate-sub', t('touch.rotate.sub')),
      ]),
    ]);
    deps.root.append(this.el, this.rotateEl);
    // the title (and the new-game flow inside it) is not gameplay: no rotate overlay over it
    const watchTitle = () => {
      const title = deps.root.querySelector<HTMLElement>(':scope > .kq-title');
      if (title && title !== this.titleEl) {
        this.titleEl = title;
        new MutationObserver(() => this.syncRotate()).observe(title, { attributes: true, attributeFilter: ['class'] });
      }
      this.syncRotate();
    };
    new MutationObserver(watchTitle).observe(deps.root, { childList: true });
    watchTitle();
    window.addEventListener('resize', () => this.syncRotate());
    window.addEventListener('orientationchange', () => this.syncRotate());
    window.visualViewport?.addEventListener('resize', () => this.syncRotate());

    // auto mode: the first real touch anywhere turns the touch UI on (touch laptops)
    window.addEventListener(
      'pointerdown',
      (e) => {
        if (e.pointerType === 'touch' && !this.touchSeen) {
          this.touchSeen = true;
          this.refresh();
        }
      },
      { capture: true },
    );
    window.addEventListener('blur', () => this.releaseAll());
    document.addEventListener('visibilitychange', () => document.hidden && this.releaseAll());
    deps.settings.subscribe((_, key) => key === 'touchControls' && this.refresh());
    deps.hud.onPrompt = (key, text) => this.setPrompt(key, text);
    deps.hud.onPromptProgress = (progress) => {
      this.interactBtn.el.style.setProperty('--kq-action-progress', `${progress * 100}%`);
    };
    deps.events.on('game:pause', ({ paused }) => {
      if (paused && this.wanted) this.releaseAll();
    });
    deps.events.on('cinematic:start', () => {
      if (this.wanted && document.documentElement.getAttribute('data-kq-cinematic') === 'locked') this.releaseAll();
    });
    for (const event of ['shift:begin', 'shift:done', 'player:died', 'save:loaded'] as const) {
      deps.events.on(event, () => {
        if (this.wanted) this.releaseAll();
      });
    }
    deps.events.on('player:fly', () => this.syncFly());
    deps.events.on('era:change', () => this.syncFly());
    deps.events.on('player:stance', ({ stance }) => {
      this.stance = stance;
      this.syncFly();
    });
    // abilities unlock by level (combat: skillsForLevel); a fresh game or a loaded save may change them
    for (const ev of ['level:up', 'stats:changed', 'game:start', 'save:loaded'] as const) deps.events.on(ev, () => this.syncSkills());
    // Boot restores the player after the save:loaded notification.
    deps.events.on('player:restored', () => this.syncFly());
    deps.events.on('game:start', () => this.syncFly());
    this.refresh();
  }

  /** Touch UI on (setting + device)? */
  get active(): boolean {
    return this.wanted;
  }

  /** Boot: gameplay running and no modal on top. */
  setPlaying(on: boolean): void {
    if (this.playing === on) return;
    this.playing = on;
    if (!on) this.releaseAll();
    this.syncVisible();
  }

  private refresh(): void {
    const was = this.wanted;
    this.wanted = touchActive(this.deps.settings.state.touchControls, this.coarse, this.touchSeen);
    this.deps.input.touchMode = this.wanted;
    document.documentElement.toggleAttribute('data-kq-touch', this.wanted);
    this.syncPromptControls();
    if (!this.wanted) this.releaseAll();
    this.syncVisible();
    this.syncFly();
    this.syncSkills();
    if (this.deps.nuts) this.setNuts(this.deps.nuts());
    if (was !== this.wanted) this.onActiveChange?.(this.wanted);
  }

  private syncPromptControls(): void {
    this.deps.hud.setTouchIcons(this.wanted ? (key) => {
      const icon = touchPromptIcon(key, null, this.photoOpen);
      if (!icon) return null;
      const state = { photoOpen: this.photoOpen, flying: this.deps.flying() };
      let svgKey: keyof typeof TOUCH_ICONS = icon;
      if (state.photoOpen && icon === 'attack') svgKey = 'shutter';
      if (state.flying && icon === 'dodge') svgKey = 'up';
      if (state.flying && icon === 'crouch') svgKey = 'down';
      return { svg: TOUCH_ICONS[svgKey], name: touchPromptName(icon, state) };
    } : null);
  }

  /** The title screen (or its new-game flow) is up. */
  private titleUp(): boolean {
    const el = this.titleEl;
    return !!el && el.isConnected && !el.classList.contains('kq-hidden') && !el.classList.contains('fade-out');
  }

  /** Portrait phone in gameplay: the rotate overlay (M-02). */
  private syncRotate(): void {
    const on = rotateWanted({ touch: this.wanted, width: window.innerWidth, height: window.innerHeight, inGame: !this.titleUp() });
    document.documentElement.toggleAttribute('data-kq-rotate', on);
    if (on !== this.rotated) {
      this.rotated = on;
      if (on) this.releaseAll();
      this.deps.onRotate?.(on);
    }
    this.rotateEl?.setAttribute('aria-hidden', String(!on));
  }

  private syncVisible(): void {
    this.syncRotate();
    this.el.classList.toggle('kq-hidden', !(this.wanted && this.playing));
    if (!(this.wanted && this.playing)) this.setSurveyMenu(null);
  }

  private setSurveyMenu(page: 'tools' | 'relief' | null): void {
    this.surveyBtn.setAttribute('aria-expanded', String(page !== null));
    this.surveyPop.classList.toggle('kq-hidden', page === null);
    this.surveyTools.classList.toggle('kq-hidden', page !== 'tools');
    this.scanPop.classList.toggle('kq-hidden', page !== 'relief');
  }

  /** Photo mode: the attack button becomes the shutter, the camera button lights up. */
  private setPhoto(on: boolean, photoBtn: HTMLElement): void {
    this.photoOpen = on;
    if (on && this.wanted) this.releaseAll();
    photoBtn.classList.toggle('on', on);
    this.attackBtn.classList.toggle('shutter', on);
    this.attackBtn.replaceChildren(svg(on ? TOUCH_ICONS.shutter : TOUCH_ICONS.attack), h('i.kq-t-ring'));
    this.attackBtn.setAttribute('aria-label', t(on ? 'touch.shutter' : 'touch.attack'));
    this.syncStage();
    this.syncPromptControls();
    const prompt = this.deps.hud.promptShown();
    this.setPrompt(prompt?.key ?? null, prompt?.text ?? null);
  }

  /**
   * Keep back the buttons the tour has not taught yet (round twenty, R20-8: ten combat and ability
   * buttons stood on screen from the first second, with combat off). Cheap: called every step.
   */
  syncStage(): void {
    const stage = this.deps.stage?.();
    const withheld = stage ? withheldButtons({ ...stage, photoOpen: this.photoOpen, groupOffer: this.groupOffer }).join(' ') : '';
    if (withheld === this.withheld) return;
    this.withheld = withheld;
    if (withheld) this.el.dataset.withheld = withheld;
    else delete this.el.dataset.withheld;
  }

  /** The throw button: there only while chestnuts are in the pack. */
  private setNuts(count: number): void {
    this.nutBtn.classList.toggle('kq-hidden', count <= 0);
    this.nutCount.textContent = count > 0 ? String(count) : '';
  }

  /** Hide the ability buttons not learnt yet. */
  syncSkills(): void {
    const ok = this.deps.skillUnlocked;
    this.skillBtns.forEach((el, i) => el.classList.toggle('kq-hidden', ok ? !ok((i + 1) as 1 | 2 | 3) : false));
  }

  private syncFly(): void {
    const can = this.deps.canFly();
    const fl = this.deps.flying();
    this.flyBtn.el.classList.toggle('kq-hidden', !can && !fl);
    this.flyBtn.el.classList.toggle('on', fl);
    this.flyBtn.el.textContent = t(fl ? 'touch.land' : 'touch.fly');
    this.surveyBtn.classList.toggle('on', fl);
    const stance = this.deps.stance?.() ?? this.stance;
    const cr = crouchButtonMode(fl, stance);
    this.crouchBtn.el.replaceChildren(svg(TOUCH_ICONS[cr.icon]));
    this.crouchBtn.el.classList.toggle('on', cr.on);
    this.crouchBtn.el.setAttribute('aria-label', t(cr.label));
    this.crouchBtn.el.setAttribute('aria-pressed', String(cr.on));
    const prone = stance === 'prone';
    this.proneBtn.classList.toggle('kq-hidden', fl);
    this.proneBtn.classList.toggle('on', prone);
    this.proneBtn.setAttribute('aria-pressed', String(prone));
    this.dodgeBtn.el.replaceChildren(svg(fl ? TOUCH_ICONS.up : TOUCH_ICONS.dodge));
    this.dodgeBtn.el.setAttribute('aria-label', t(fl ? 'touch.up' : 'touch.dodge'));
  }

  /**
   * The HUD's prompt changed: the button that answers it lights up, and the interact button carries
   * an interact prompt's text ("Lauschen", "Untersuchen" …).
   */
  setPrompt(key: string | null, text: string | null): void {
    const icon = touchPromptIcon(key, text, this.attackBtn.classList.contains('shutter'));
    const mine = icon === 'interact' && !!text?.trim();
    // Give long prompts the separate HUD lane; keep the answer on the same button.
    const long = mine && text!.length > 48;
    const copy = mine ? touchPromptCopy(text!) : '';
    this.interactText.textContent = mine && !long ? copy : t('touch.interact.short');
    this.interactBtn.el.setAttribute('aria-label', mine ? `${t('touch.interact.short')} – ${copy}` : t('touch.interact'));
    this.interactBtn.el.classList.toggle('kq-t-long', long);
    this.interactBtn.el.classList.toggle('lit', mine);
    for (const b of this.el.querySelectorAll('.cue')) b.classList.remove('cue');
    if (icon && icon !== 'interact') this.el.querySelector(`[data-testid="touch-${icon}"]`)?.classList.add('cue');
    if (icon === 'fly' || icon === 'relief' || icon === 'map' || icon === 'inventory' || icon === 'camera-mode') this.surveyBtn.classList.add('cue');
  }

  /** A pressable button: holds its actions while the finger is down. */
  private wire(b: Btn): void {
    const pointerHeld = () => [...this.btnHeld.values()].includes(b);
    const held = () => this.btnTaps.has(b) || pointerHeld();
    const press = () => {
      if (held()) return false;
      for (const a of b.actions) this.deps.input.press(a, true);
      return true;
    };
    const release = () => {
      if (!held()) for (const a of b.actions) this.deps.input.press(a, false);
    };
    b.el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      try {
        b.el.setPointerCapture(e.pointerId);
      } catch {
        /* synthetic pointer */
      }
      press();
      this.btnHeld.set(e.pointerId, b);
      b.el.classList.add('down');
    });
    const up = (e: PointerEvent) => {
      e.stopPropagation();
      if (this.btnHeld.get(e.pointerId) !== b) return;
      this.btnHeld.delete(e.pointerId);
      if (e.type === 'pointerup') swallowNextClick(b.el, e);
      if (pointerHeld()) return;
      if (!this.btnTaps.has(b) && e.type !== 'pointerup') this.deps.input.releaseVirtual(b.actions);
      else release();
      b.el.classList.remove('down');
    };
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) b.el.addEventListener(ev, up);
    b.el.addEventListener('pointermove', (e) => {
      e.stopPropagation();
      if (this.btnHeld.get(e.pointerId) !== b) return;
      const { left, right, top, bottom } = b.el.getBoundingClientRect();
      if (e.clientX < left || e.clientX >= right || e.clientY < top || e.clientY >= bottom) up(e);
    });
    // keyboard / screen-reader activation still works as a tap
    b.el.addEventListener('click', (e) => {
      if ((e as PointerEvent).pointerType || e.detail > 0 || !this.playing || this.rotated) return;
      const tap = this.btnTaps.get(b);
      if (tap !== undefined) clearTimeout(tap);
      press();
      this.btnTaps.set(b, window.setTimeout(() => {
        this.btnTaps.delete(b);
        release();
      }, 60));
    });
  }

  /** A button with a plain action on release. */
  private tap(el: HTMLElement, fn: () => void): void {
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (this.tapContacts.has(el)) return;
      this.tapContacts.set(el, new PointerTap(e));
      if (e.isTrusted) el.setPointerCapture(e.pointerId);
    });
    el.addEventListener('pointermove', (e) => {
      e.stopPropagation();
      const contact = this.tapContacts.get(el);
      if (contact?.id === e.pointerId && !contact.withinSlop(e)) this.tapContacts.delete(el);
    });
    const finish = (e: PointerEvent) => {
      e.stopPropagation();
      const contact = this.tapContacts.get(el);
      if (contact?.id !== e.pointerId) return;
      this.tapContacts.delete(el);
      if (!contact.completes(e) || !this.playing || this.rotated) return;
      swallowNextClick(el, e);
      fn();
    };
    for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) el.addEventListener(name, finish);
    el.addEventListener('click', (e) => {
      if (!(e as PointerEvent).pointerType && e.detail === 0 && this.playing && !this.rotated) fn();
    });
  }

  private surfaceDown(e: PointerEvent): void {
    if (!this.photoOpen && e.pointerType === 'touch' && e.isPrimary && e.target === this.el) this.surfaceTap = new PointerTap(e);
    e.preventDefault();
    this.setSurveyMenu(null);
    try {
      this.el.setPointerCapture(e.pointerId);
    } catch {
      /* synthetic */
    }
    const leftZone = e.clientX < window.innerWidth * 0.42;
    if (leftZone && this.stickId === null) {
      this.stickId = e.pointerId;
      this.deps.input.touchStickActive = true;
      // keep the base on screen (safe areas and edges)
      this.stickOrigin = { x: e.clientX, y: e.clientY };
      this.stick.style.left = `clamp(calc(58px + var(--kq-safe-l)), ${e.clientX}px, calc(100% - 58px - var(--kq-safe-r)))`;
      this.stick.style.top = `clamp(calc(58px + var(--kq-safe-t)), ${e.clientY}px, calc(100% - 58px - var(--kq-safe-b)))`;
      this.stick.classList.remove('kq-hidden');
      this.moveStick(e.clientX, e.clientY);
    } else {
      this.looks.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }
  }

  private surfaceMove(e: PointerEvent): void {
    if (this.surfaceTap?.id === e.pointerId && !this.surfaceTap.withinSlop(e)) this.surfaceTap = null;
    if (e.pointerId === this.stickId) {
      this.moveStick(e.clientX, e.clientY);
      return;
    }
    const last = this.looks.get(e.pointerId);
    if (!last) return;
    const d = lookDelta(e.clientX - last.x, e.clientY - last.y);
    last.x = e.clientX;
    last.y = e.clientY;
    this.deps.input.addLook(d.dx, d.dy);
  }

  private surfaceUp(e: PointerEvent): void {
    if (e.pointerId === this.stickId) {
      this.stickId = null;
      this.deps.input.touchStickActive = false;
      this.stick.classList.add('kq-hidden');
      this.setHeld([]);
    }
    this.looks.delete(e.pointerId);
    if (this.surfaceTap?.id !== e.pointerId) return;
    const tapped = this.surfaceTap.completes(e);
    this.surfaceTap = null;
    if (tapped && document.elementFromPoint(e.clientX, e.clientY) === this.el) {
      if (this.deps.measuring()) {
        this.deps.input.press('interact', true);
        this.deps.input.press('interact', false);
      } else this.deps.dismissNoticeAt(e.clientX, e.clientY);
    }
  }

  private moveStick(x: number, y: number): void {
    const r = stickToMove(x - this.stickOrigin.x, y - this.stickOrigin.y);
    this.knob.style.transform = `translate(${r.knobX}px, ${r.knobY}px)`;
    if (r.actions.length) this.stickGhost.classList.add('kq-hidden');
    this.stick.classList.toggle('sprint', r.actions.includes('sprint'));
    this.setHeld(r.actions);
  }

  private setHeld(next: Action[]): void {
    const { press, release } = diffHeld(this.held, next);
    for (const a of release) this.deps.input.press(a, false);
    for (const a of press) this.deps.input.press(a, true);
    this.held = next;
  }

  /** Let go of everything (modal, pause, blur, touch off). */
  releaseAll(): void {
    this.setSurveyMenu(null);
    this.held = [];
    this.stickId = null;
    this.stick.classList.add('kq-hidden');
    this.looks.clear();
    this.surfaceTap = null;
    this.btnHeld.clear();
    this.tapContacts.clear();
    for (const tap of this.btnTaps.values()) clearTimeout(tap);
    this.btnTaps.clear();
    for (const b of this.el.querySelectorAll('.down')) b.classList.remove('down');
    this.deps.input.releaseVirtual();
    this.deps.input.takeMouse();
  }
}
