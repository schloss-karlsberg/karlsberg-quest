import type { Action } from './input';

/**
 * Pure touch input mapping (phase 1 of docs/PERF-MOBILE-RESEARCH.md §B), tested in
 * tests/touchMap.test.ts. The DOM side lives in src/ui/touch.ts; it feeds `Input.press()` and
 * `Input.addLook()` with what these functions decide, so no feature system knows about touch.
 */

/** "Touch-Steuerung" setting: Auto follows the device, An / Aus force it. */
export type TouchSetting = 'auto' | 'on' | 'off';
export const TOUCH_SETTINGS: readonly TouchSetting[] = ['auto', 'on', 'off'];

export const TOUCH = {
  /** Stick radius in CSS px (the knob's travel). */
  stickRadius: 56,
  /** Below this share of the radius the stick does nothing. */
  deadZone: 0.22,
  /** A direction counts once its axis passes this share (8-way with diagonals). */
  axis: 0.38,
  /** Pushed to the rim: sprint. */
  sprintAt: 0.92,
  /** Drag-look: CSS px of finger travel → mouse-look px (then the mouse sensitivity applies). */
  lookScale: 1.8,
  /** Longer than this is a hold (Wuchthieb charge, Lauschen, Epoche zurück). Matches combat's 0.45 s. */
  holdMs: 450,
} as const;

export interface StickResult {
  /** Movement actions to hold. */
  actions: Action[];
  /** 0..1 of the radius (after clamping). */
  magnitude: number;
  /** Knob offset in px, clamped to the radius. */
  knobX: number;
  knobY: number;
}

/** Stick offset (finger − origin, screen px, y down) → held movement actions. */
export function stickToMove(dx: number, dy: number, radius: number = TOUCH.stickRadius): StickResult {
  const len = Math.hypot(dx, dy);
  const k = len > radius ? radius / len : 1;
  const knobX = dx * k;
  const knobY = dy * k;
  const magnitude = radius > 0 ? Math.min(1, len / radius) : 0;
  const actions: Action[] = [];
  if (magnitude >= TOUCH.deadZone && len > 0) {
    const nx = dx / len;
    const ny = dy / len;
    if (ny < -TOUCH.axis) actions.push('forward');
    if (ny > TOUCH.axis) actions.push('back');
    if (nx < -TOUCH.axis) actions.push('left');
    if (nx > TOUCH.axis) actions.push('right');
    // sprint only while going forward-ish (running backwards is not a thing)
    if (magnitude >= TOUCH.sprintAt && ny < -TOUCH.axis) actions.push('sprint');
  }
  return { actions, magnitude, knobX, knobY };
}

/** Which actions to press and release to get from `prev` to `next` held sets. */
export function diffHeld(prev: readonly Action[], next: readonly Action[]): { press: Action[]; release: Action[] } {
  return { press: next.filter((a) => !prev.includes(a)), release: prev.filter((a) => !next.includes(a)) };
}

/** Finger travel → look px for `Input.addLook` (the player's mouse sensitivity / invert apply after). */
export function lookDelta(dx: number, dy: number, scale: number = TOUCH.lookScale): { dx: number; dy: number } {
  return { dx: dx * scale, dy: dy * scale };
}

/** Is the touch UI on? Auto: a coarse primary pointer, or a touch seen this session. */
export function touchActive(setting: TouchSetting | undefined, coarse: boolean, touchSeen: boolean): boolean {
  if (setting === 'on') return true;
  if (setting === 'off') return false;
  return coarse || touchSeen;
}

/** Buttons the guided tour keeps back until they are taught or usable (round twenty, R20-8). */
export type TouchWithheld = 'attack' | 'dodge' | 'bannlicht' | 'lock' | 'balm' | 'shift' | 'skills';

export interface TouchStage {
  /** The guided tour is running. */
  tour: boolean;
  /** `combat.disabled`: no fighting yet. */
  combatOff: boolean;
  /** The borrowed staff is in the pack (it cuts ferns from the Weiher on). */
  armed: boolean;
  /** The phone is up: the attack button is the shutter. */
  photoOpen: boolean;
  /** „Zur Gruppe“ is on offer (`group:find`): the Epoche button carries it. */
  groupOffer: boolean;
}

/**
 * The tour starts with stick, look, Aktion, crouch and the phone. The attack button comes with the
 * staff (or as the shutter), Ausweichen with the first fight in 1789, Bannlicht, Zielen, Balsam,
 * the abilities and Epoche when the tour is over. Epoche also shows while it offers „Zur Gruppe“.
 */
export function withheldButtons(s: TouchStage): TouchWithheld[] {
  if (!s.tour) return [];
  const out: TouchWithheld[] = ['bannlicht', 'lock', 'balm', 'skills'];
  if (!s.groupOffer) out.push('shift');
  if (s.combatOff) {
    out.push('dodge');
    if (!s.armed && !s.photoOpen) out.push('attack');
  }
  return out;
}

/** Below this short side (CSS px) a device counts as a phone: tablets keep portrait. */
export const ROTATE_MAX_SHORT_SIDE = 600;

export interface RotateQuery {
  /** Touch UI on. */
  touch: boolean;
  /** Viewport in CSS px. */
  width: number;
  height: number;
  /** Gameplay (no title screen, no new-game flow); a modal over gameplay still counts. */
  inGame: boolean;
}

/**
 * The "please turn the phone" overlay: only on a touch phone held upright, and only in gameplay.
 * The title, Neuigkeiten, the settings and the new-game screens read fine in portrait (M-02).
 */
export function rotateWanted(q: RotateQuery): boolean {
  return q.touch && q.inGame && q.height > q.width && Math.min(q.width, q.height) < ROTATE_MAX_SHORT_SIDE;
}

export function isTouchSetting(v: unknown): v is TouchSetting {
  return v === 'auto' || v === 'on' || v === 'off';
}

/**
 * The touch button that stands for a prompt's key label (what the HUD shows instead of the key
 * cap): 'E' → interact … Unknown labels fall back to the interact button (every in-world prompt
 * is answered with it). 'Maus' (look / aim) has no button: it gets the neutral swipe hint ('look'),
 * never the interact hand.
 */
export type TouchIcon = 'interact' | 'attack' | 'dodge' | 'bannlicht' | 'shift' | 'fly' | 'map' | 'balm' | 'lock' | 'crouch' | 'prone' | 'lantern' | 'relief' | 'pause' | 'photo' | 'look' | 'throw' | 'inventory' | 'camera-mode';

/** Virtual actions for the stance and lantern controls. */
export const TOUCH_BUTTON_ACTIONS = {
  crouch: ['crouch', 'down'],
  prone: ['prone'],
  lantern: ['lantern'],
} satisfies Partial<Record<TouchIcon, Action[]>>;

const KEY_ICON: Record<string, TouchIcon> = {
  E: 'interact',
  Q: 'shift',
  G: 'bannlicht',
  'MAUS RECHTS': 'bannlicht',
  RMB: 'bannlicht',
  'MAUS LINKS': 'attack',
  LMB: 'attack',
  KLICK: 'attack',
  K: 'attack',
  LEERTASTE: 'dodge',
  SPACE: 'dodge',
  M: 'map',
  H: 'balm',
  TAB: 'lock',
  C: 'crouch',
  X: 'prone',
  L: 'lantern',
  N: 'photo',
  F: 'throw',
  MAUS: 'look',
  MOUSE: 'look',
  '1': 'fly',
  '2': 'relief',
  '3': 'relief',
  '4': 'relief',
  '5': 'relief',
  '^': 'relief',
  ESC: 'pause',
  P: 'pause',
  I: 'inventory',
  F5: 'camera-mode',
  // touch mode: prompts may carry the touch button's name instead of a key (`touchName`)
  HIEB: 'attack',
  AUSWEICHEN: 'dodge',
  BANNLICHT: 'bannlicht',
  ZIEL: 'lock',
  BALSAM: 'balm',
  AKTION: 'interact',
  EPOCHE: 'shift',
  KARTE: 'map',
  FLIEGEN: 'fly',
  GEISTERBLICK: 'fly',
  LANDEN: 'fly',
  STEIGEN: 'dodge',
  SINKEN: 'crouch',
  DUCKEN: 'crouch',
  HINLEGEN: 'prone',
  LATERNE: 'lantern',
  RELIEF: 'relief',
  PAUSE: 'pause',
  FOTOMODUS: 'photo',
  KASTANIE: 'throw',
  'AUSRÜSTUNG UND TALENTE': 'inventory',
  'KAMERA WECHSELN': 'camera-mode',
};

export function touchIconFor(key: string): TouchIcon {
  const k = key.trim().toUpperCase();
  return KEY_ICON[k] ?? KEY_ICON[k.split(/\s*[/·]\s*/)[0] ?? ''] ?? 'interact';
}

/**
 * Which touch button answers a HUD prompt (key + text): null when none does. Movement and sprint
 * prompts belong to the stick (M-05). A photo prompt points to the shutter once the phone is up.
 */
export function touchPromptIcon(key: string | null, text: string | null | undefined, photoOpen = false): TouchIcon | null {
  if (!key) return text?.trim() ? 'interact' : null;
  if (/^\s*(?:W\s*[,·/]?\s*A\s*[,·/]?\s*S\s*[,·/]?\s*D|Umschalt|Shift)\b/i.test(key)) return null;
  const icon = touchIconFor(key);
  return icon === 'photo' && photoOpen ? 'attack' : icon;
}

/**
 * German name of the on-screen button that does `action` (what text says on touch where it would
 * name a key: "das Bannlicht (Bannlicht)", "Auf Balsam"). The abilities are the numbered buttons.
 * Null: no touch button for it (the caller keeps the key label).
 */
const TOUCH_NAMES: Partial<Record<Action, string>> = {
  attack: 'Hieb',
  dodge: 'Ausweichen',
  bannlicht: 'Bannlicht',
  lockOn: 'Ziel',
  quickUse: 'Balsam',
  interact: 'Aktion',
  listen: 'Aktion',
  shift: 'Epoche',
  map: 'Karte',
  inventory: 'Ausrüstung und Talente',
  cameraMode: 'Kamera wechseln',
  fly: 'Geisterblick',
  measure: 'Messen',
  xray: 'Röntgenblick',
  plans: 'Planblatt',
  scan: 'Relief',
  up: 'Steigen',
  down: 'Sinken',
  crouch: 'Ducken',
  prone: 'Hinlegen',
  lantern: 'Laterne',
  pause: 'Pause',
  photo: 'Fotomodus',
  throw: 'Kastanie',
  skill1: '1',
  skill2: '2',
  skill3: '3',
};

/**
 * A prompt's words as a touch control shows them. Prompt text is written to follow the key cap
 * on a desktop („E halten – Lauschen“); touch shows no key, so the words open the line and start
 * with a capital letter („Halten – Lauschen“, round-twelve retest F-A5).
 */
export function touchPromptCopy(text: string): string {
  const start = text.search(/\S/);
  if (start < 0) return text;
  return text.slice(0, start) + text.charAt(start).toLocaleUpperCase('de') + text.slice(start + 1);
}

export function touchHoldPrompt(text: string, control: string): string | null {
  const match = /^(?:gedrückt )?halten(\s*[:–-]\s*.*)?$/i.exec(text);
  return match ? `${control} halten${match[1] ?? ''}` : null;
}

export function touchName(action: Action): string | null {
  return TOUCH_NAMES[action] ?? null;
}

const PROMPT_ACTIONS: Record<Exclude<TouchIcon, 'look'>, Action> = {
  interact: 'listen', attack: 'attack', dodge: 'dodge', bannlicht: 'bannlicht', shift: 'shift',
  fly: 'fly', map: 'map', balm: 'quickUse', lock: 'lockOn', crouch: 'crouch', prone: 'prone',
  lantern: 'lantern', relief: 'scan', pause: 'pause', photo: 'photo', throw: 'throw',
  inventory: 'inventory', 'camera-mode': 'cameraMode',
};

/** The visible name beside a touch prompt icon. */
export function touchPromptName(icon: TouchIcon, state: { photoOpen: boolean; flying: boolean }): string {
  if (icon === 'look') return 'Umsehen';
  if (icon === 'attack' && state.photoOpen) return 'Auslöser';
  if (state.flying) {
    if (icon === 'fly') return 'Landen';
    if (icon === 'dodge') return TOUCH_NAMES.up!;
    if (icon === 'crouch') return TOUCH_NAMES.down!;
  }
  return TOUCH_NAMES[PROMPT_ACTIONS[icon]]!;
}

/**
 * The crouch button in the thumb arc (one button, two jobs, like C on the keyboard): on foot a
 * tap toggles crouching (sneaking; active while crouched), in the spirit view it is held to sink.
 */
export function crouchButtonMode(flying: boolean, stance: string): { icon: 'crouch' | 'down'; on: boolean; label: 'touch.crouch' | 'touch.down' } {
  return flying ? { icon: 'down', on: false, label: 'touch.down' } : { icon: 'crouch', on: stance === 'crouch', label: 'touch.crouch' };
}
