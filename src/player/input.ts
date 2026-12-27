/**
 * Keyboard + mouse input with named actions (remappable). Edge-triggered presses are queued
 * and consumed by fixed-step updates (`wasPressed`), held keys are polled (`isDown`).
 */
export type Action =
  | 'forward'
  | 'back'
  | 'left'
  | 'right'
  | 'sprint'
  | 'crouch'
  | 'prone'
  | 'fly'
  | 'up'
  | 'down'
  | 'interact'
  | 'listen'
  | 'lantern'
  | 'map'
  | 'measure'
  | 'shift'
  | 'scan'
  | 'scan0'
  | 'scan1'
  | 'scan2'
  | 'scan3'
  | 'pause'
  /** Röntgenblick (point cloud under the canopy), tools system. */
  | 'xray'
  /** Baumeister: plan sheet / confidence view, tools system. */
  | 'plans'
  /** Keyboard look (play without a mouse): ← / → turn, Bild↑ / Bild↓ tilt (src/player/keyTurn.ts). */
  | 'lookLeft'
  | 'lookRight'
  | 'lookUp'
  | 'lookDown'
  // ---- Action-RPG (docs/ACTION-RPG.md §3): read by combat / progression / quests ----
  /** Hieb (tap) / Wuchthieb (hold ≥ 0.45 s, release). Shares LMB with `interact` (measuring wins). */
  | 'attack'
  /** Bannlicht: the lantern flares in a cone. */
  | 'bannlicht'
  /** Ausweichrolle. Shares Space with `up` (which takes precedence while flying or prone). */
  | 'dodge'
  /** Quick-use item (Kräuterbalsam …). */
  | 'quickUse'
  /** Open Ausrüstung & Talente. */
  | 'inventory'
  /** Abilities (combat variety pass, §4.2): Ausfall (level 2), Erdstoß (4), Wirbel (6). T / Z(Y) / U: one row, free keys. */
  | 'skill1'
  | 'skill2'
  | 'skill3'
  /** Third-person action camera: soft lock-on (Tab / middle mouse): lock the best target, cycle, release. */
  | 'lockOn'
  /** Switch between the over-the-shoulder camera and first person. */
  | 'cameraMode'
  /** Smartphone photo mode (src/systems/photo): N raises / lowers the phone (P is pause). */
  | 'photo'
  /** Throw a chestnut (src/systems/forage): hold to see the arc, let go to throw. */
  | 'throw'
  /** Fun extra, desktop only (src/systems/say): the player character says one of his lines. */
  | 'say';

export const DEFAULT_BINDINGS: Record<Action, string[]> = {
  forward: ['KeyW', 'ArrowUp'],
  back: ['KeyS', 'ArrowDown'],
  left: ['KeyA'],
  right: ['KeyD'],
  sprint: ['ShiftLeft', 'ShiftRight'],
  crouch: ['KeyC'],
  prone: ['KeyX'],
  fly: ['Digit1'],
  up: ['Space'],
  down: ['KeyC', 'ControlLeft'],
  interact: ['Mouse0'],
  listen: ['KeyE'],
  lantern: ['KeyL'],
  map: ['KeyM'],
  measure: ['Digit3'],
  shift: ['KeyQ'],
  scan: ['Digit2'],
  scan0: ['Backquote'],
  // Direct relief modes are used by the touch submenu and old custom bindings.
  scan1: [],
  scan2: [],
  scan3: [],
  pause: ['Escape', 'KeyP'],
  xray: ['Digit4'],
  plans: ['Digit5'],
  // ← / → turn the view (§3.4: a fallback to mouse look for automation and accessibility); A / D strafe
  lookLeft: ['ArrowLeft', 'Comma', 'Numpad4'],
  lookRight: ['ArrowRight', 'Period', 'Numpad6'],
  lookUp: ['PageUp', 'Numpad8'],
  lookDown: ['PageDown', 'Numpad2'],
  attack: ['Mouse0', 'KeyK'],
  bannlicht: ['Mouse2', 'KeyG'],
  dodge: ['Space'],
  quickUse: ['KeyH'],
  inventory: ['KeyI'],
  skill1: ['KeyT'],
  skill2: ['KeyY'],
  skill3: ['KeyU'],
  lockOn: ['Tab', 'Mouse1'],
  cameraMode: ['F5'],
  photo: ['KeyN'],
  throw: ['KeyF'],
  say: ['KeyJ'],
};

/**
 * Actions that may share a key: C (crouch on foot, down while flying), LMB (measure click while
 * measuring, else attack), Space (dodge standing or crouched, up while flying or prone).
 */
export const SHARED_KEYS: [Action, Action][] = [
  ['crouch', 'down'],
  ['interact', 'attack'],
  ['up', 'dodge'],
];

/** Actions the player can rebind in the settings, in display order. */
export const REBINDABLE: Action[] = [
  'forward', 'back', 'left', 'right', 'sprint', 'crouch', 'prone', 'fly', 'up', 'down',
  'listen', 'lantern', 'shift', 'scan', 'scan0', 'map', 'measure', 'xray', 'plans',
  'attack', 'bannlicht', 'dodge', 'quickUse', 'inventory', 'skill1', 'skill2', 'skill3', 'lockOn', 'cameraMode', 'photo', 'throw', 'say',
  'lookLeft', 'lookRight', 'lookUp', 'lookDown',
];

const OLD_SURVEY_BINDINGS = {
  fly: ['KeyF'], scan0: ['Digit0', 'Backquote'], scan1: ['Digit1'], scan2: ['Digit2'],
  scan3: ['Digit3'], measure: ['KeyR'], xray: ['KeyV', 'Digit4'], plans: ['KeyB'],
} satisfies Partial<Record<Action, string[]>>;

/** Follow the new defaults and let existing custom keys take priority over newly assigned keys. */
export function migrateSurveyBindings(saved: Record<string, string[]>): Record<string, string[]> {
  const overrides = { ...saved };
  for (const [action, old] of Object.entries(OLD_SURVEY_BINDINGS)) {
    const codes = overrides[action];
    if (Array.isArray(codes) && codes.length === old.length && codes.every((code, i) => code === old[i])) {
      delete overrides[action];
    }
  }
  const claimed = new Set(Object.keys(DEFAULT_BINDINGS).flatMap((action) => {
    const codes = overrides[action];
    return Array.isArray(codes) ? codes : [];
  }));
  for (const action of ['fly', 'scan', 'scan0', 'measure', 'xray', 'plans'] as const) {
    if (Array.isArray(overrides[action])) continue;
    const codes = DEFAULT_BINDINGS[action].filter((code) => !claimed.has(code));
    if (codes.length !== DEFAULT_BINDINGS[action].length) overrides[action] = codes;
  }
  return overrides;
}

/**
 * A default key added after the player saved their bindings (`throw` on F) gives way to a key
 * they already put there: the new action keeps only its unclaimed defaults.
 */
export function yieldNewDefaults(saved: Record<string, string[]>, actions: readonly Action[] = ['throw']): Record<string, string[]> {
  const overrides = { ...saved };
  const claimed = new Set(Object.values(overrides).flatMap((codes) => (Array.isArray(codes) ? codes : [])));
  for (const action of actions) {
    if (Array.isArray(overrides[action])) continue;
    const codes = DEFAULT_BINDINGS[action].filter((code) => !claimed.has(code));
    if (codes.length !== DEFAULT_BINDINGS[action].length) overrides[action] = codes;
  }
  return overrides;
}

/**
 * Effective bindings: defaults with the player's per-action overrides (`settings.bindings`, full
 * code lists). Pure; tested.
 */
export function effectiveBindings(overrides: Partial<Record<string, string[]>> = {}): Record<Action, string[]> {
  const out = structuredClone(DEFAULT_BINDINGS);
  for (const a of Object.keys(out) as Action[]) {
    const o = overrides[a];
    if (Array.isArray(o)) out[a] = o.filter((c) => typeof c === 'string');
  }
  return out;
}

/**
 * Add `code` to `action` and take it away from every other action (except the allowed shared
 * pairs). Returns the new override map (only the actions that differ from the defaults).
 */
export function bindKey(overrides: Partial<Record<string, string[]>>, action: Action, code: string): Record<string, string[]> {
  const eff = effectiveBindings(overrides);
  const shared = (a: Action, b: Action) => SHARED_KEYS.some(([x, y]) => (x === a && y === b) || (x === b && y === a));
  for (const a of Object.keys(eff) as Action[]) {
    if (a !== action && !shared(a, action)) eff[a] = eff[a].filter((c) => c !== code);
  }
  if (!eff[action].includes(code)) eff[action] = [...eff[action], code];
  return diffBindings(eff);
}

/** Only the actions whose codes differ from the defaults. */
export function diffBindings(eff: Record<Action, string[]>): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const a of Object.keys(eff) as Action[]) {
    const d = DEFAULT_BINDINGS[a];
    const e = eff[a];
    if (e.length !== d.length || e.some((c, i) => c !== d[i])) out[a] = [...e];
  }
  return out;
}

export class Input {
  bindings: Record<Action, string[]> = structuredClone(DEFAULT_BINDINGS);
  private readonly down = new Set<string>();
  private readonly pressedCodes = new Set<string>();
  private readonly shiftedCodes = new Set<string>();
  private readonly cancelledActions = new Set<Action>();
  private mdx = 0;
  private mdy = 0;
  /** Accumulated wheel notches since the last `takeWheel()` (+ = towards you / zoom out). */
  private wheel = 0;
  private gameplayEnabled = true;
  /**
   * Actions hidden from every reader while a mode owns their keys (photo mode: the click is the
   * shutter, the right click puts the phone away). The owner reads them with `raw = true`.
   */
  readonly muted = new Set<Action>();
  private readonly listeners: [EventTarget, string, EventListener][] = [];

  constructor(private readonly canvas: HTMLElement) {
    const on = (t: EventTarget, type: string, fn: EventListener, opts?: AddEventListenerOptions) => {
      t.addEventListener(type, fn, opts);
      this.listeners.push([t, type, fn]);
    };
    on(window, 'keydown', (e) => {
      const ev = e as KeyboardEvent;
      if (isTyping(ev.target)) return;
      if (!this.enabled && ev.code !== 'Escape') return;
      if (!ev.repeat) {
        this.pressedCodes.add(ev.code);
        if (ev.shiftKey) this.shiftedCodes.add(ev.code);
      }
      this.down.add(ev.code);
      if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown', 'F5'].includes(ev.code) && this.enabled) ev.preventDefault();
    });
    on(window, 'keyup', (e) => this.down.delete((e as KeyboardEvent).code));
    on(window, 'blur', () => this.cancelInput());
    let hadLock = this.locked;
    on(document, 'pointerlockchange', () => {
      const locked = this.locked;
      if (hadLock && !locked) {
        // A release can swallow mouseup. Keyboard and touch holds still belong to their inputs.
        this.cancelInput(true);
      }
      hadLock = locked;
    });
    on(document, 'mousemove', (e) => {
      if (!this.locked || !this.enabled) return;
      const ev = e as MouseEvent;
      this.mdx += ev.movementX;
      this.mdy += ev.movementY;
    });
    on(canvas, 'mousedown', (e) => {
      if (!this.enabled) return;
      const code = `Mouse${(e as MouseEvent).button}`;
      this.pressedCodes.add(code);
      this.down.add(code);
      // the middle button is the lock-on: no auto-scroll cursor over the game
      if ((e as MouseEvent).button === 1) e.preventDefault();
    });
    // the wheel zooms the third-person camera
    on(
      canvas,
      'wheel',
      (e) => {
        if (!this.enabled) return;
        const ev = e as WheelEvent;
        const px = ev.deltaMode === 1 ? ev.deltaY * 40 : ev.deltaMode === 2 ? ev.deltaY * 800 : ev.deltaY;
        this.addWheel(Math.max(-3, Math.min(3, px / 100)));
        ev.preventDefault();
      },
      { passive: false },
    );
    on(window, 'mouseup', (e) => this.down.delete(`Mouse${(e as MouseEvent).button}`));
    // the right button is the Bannlicht: no context menu over the game
    on(canvas, 'contextmenu', (e) => e.preventDefault());
  }

  /** False while a menu/modal has focus. Each change starts a fresh batch of input. */
  get enabled(): boolean {
    return this.gameplayEnabled;
  }

  set enabled(value: boolean) {
    if (value === this.gameplayEnabled) return;
    this.gameplayEnabled = value;
    this.clearPending();
  }

  /** Drops queued edges and mouse deltas. Cancellations stay for the next step: a pause menu opened by a
   *  pointer-lock loss must not hide a cancelled mouse attack from combat. */
  private clearPending(): void {
    this.pressedCodes.clear();
    this.shiftedCodes.clear();
    this.mdx = this.mdy = this.wheel = 0;
  }

  /** Drop contacts that may never deliver a release after the view is interrupted. */
  cancelHeldInput(): void {
    this.cancelInput();
  }

  private cancelInput(mouseOnly = false): void {
    const matches = (code: string) => !mouseOnly || code.startsWith('Mouse');
    for (const action of Object.keys(this.bindings) as Action[]) {
      const held = [virtualCode(action), ...this.bindings[action]].filter((code) => this.down.has(code));
      if (held.length > 0 && held.every(matches)) this.cancelledActions.add(action);
    }
    for (const codes of [this.down, this.pressedCodes, this.shiftedCodes]) {
      for (const code of codes) if (matches(code)) codes.delete(code);
    }
    this.mdx = this.mdy = this.wheel = 0;
  }

  get locked(): boolean {
    return document.pointerLockElement === this.canvas;
  }

  /** A lock request is in flight (a second one in the same moment makes the first one fail). */
  private lockPending = false;
  /** The game wants the mouse for play: set by `requestLock()`, cleared by `releaseLock()`. */
  private lockWanted = false;

  requestLock(): void {
    if (this.touchMode) return;
    this.lockWanted = true;
    if (this.locked || this.lockPending) return;
    try {
      const p = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined;
      if (p && typeof p.then === 'function') {
        this.lockPending = true;
        p.then(
          () => (this.lockPending = false),
          () => (this.lockPending = false),
        );
      }
    } catch {
      /* not allowed (headless, iframe) */
      this.lockPending = false;
    }
  }

  /**
   * True from a game-side `releaseLock()` until the next pointer-lock change has been read with
   * `takeSelfRelease()`: the unlock that follows is the game's own (a modal opened), not the player's
   * Escape, so it must not open the pause menu once that modal has closed again.
   */
  private selfRelease = false;

  releaseLock(): void {
    // a request still in flight lands later: `dropUnwantedLock()` lets go of it then
    this.lockWanted = false;
    if (!this.locked) return;
    this.selfRelease = true;
    document.exitPointerLock();
  }

  /**
   * The browser grants pointer lock asynchronously. A lock that lands after the game let go of the
   * mouse (the title, a modal or the staged ending opened while the request was in flight) is
   * released at once, so the cursor can reach their buttons. Call on `pointerlockchange`, after
   * `takeSelfRelease()`; true when it released the lock.
   */
  dropUnwantedLock(): boolean {
    if (!this.locked || this.lockWanted) return false;
    this.releaseLock();
    return true;
  }

  /** Read (and clear) whether the last unlock came from `releaseLock()`. */
  takeSelfRelease(): boolean {
    const r = this.selfRelease;
    this.selfRelease = false;
    return r;
  }

  /** Apply the player's overrides (settings.bindings) on top of the defaults. */
  setBindings(overrides: Partial<Record<string, string[]>>): void {
    this.bindings = effectiveBindings(overrides);
  }

  isDown(a: Action, raw = false): boolean {
    if (!this.enabled) return false;
    if (!raw && this.muted.has(a)) return false;
    return this.matches(a, this.down);
  }

  /** True if the action was pressed since the last `endStep()`. */
  wasPressed(a: Action, raw = false): boolean {
    if (!this.enabled && a !== 'pause') return false;
    if (!raw && this.muted.has(a)) return false;
    return this.matches(a, this.pressedCodes);
  }

  /** Spend a press so a later reader cannot take the same action after its prompt clears. */
  consumePress(a: Action): boolean {
    if (!this.wasPressed(a)) return false;
    this.pressedCodes.delete(virtualCode(a));
    for (const code of this.bindings[a]) this.pressedCodes.delete(code);
    return true;
  }

  private matches(action: Action, codes: ReadonlySet<string>): boolean {
    if (codes.size === 0) return false;
    if (codes.has(virtualCode(action))) return true;
    for (const code of this.bindings[action]) if (codes.has(code)) return true;
    return false;
  }

  /** A focus change dropped the held action before this step could see a normal release. */
  wasCancelled(a: Action): boolean {
    return this.cancelledActions.has(a);
  }

  /** Read Shift from the keydown, even if the key was released before the simulation step. */
  wasPressedWithShift(a: Action): boolean {
    return this.wasPressed(a) && this.bindings[a].some((c) => this.shiftedCodes.has(c));
  }

  /** Accumulated mouse movement since the last call (pixels). */
  takeMouse(): { dx: number; dy: number } {
    const r = { dx: this.mdx, dy: this.mdy };
    this.mdx = this.mdy = 0;
    return r;
  }

  /** Wheel notches since the last call (+ = scrolled towards you: zoom out). */
  takeWheel(): number {
    const w = this.wheel;
    this.wheel = 0;
    return w;
  }

  /** Called by the loop after every fixed update: forget edge presses and cancellations. */
  endStep(): void {
    this.pressedCodes.clear();
    this.shiftedCodes.clear();
    this.cancelledActions.clear();
  }

  /** Simulate input (tests, debug hooks). `edge: false` holds a key down without a new press (pilot holds). */
  simulate(code: string, down: boolean, edge = true): void {
    if (down) {
      if (edge) {
        this.pressedCodes.add(code);
        if (this.down.has('ShiftLeft') || this.down.has('ShiftRight')) this.shiftedCodes.add(code);
      }
      this.down.add(code);
    } else this.down.delete(code);
  }

  /**
   * Press / release an action directly, independent of key bindings (touch buttons, src/ui/touch.ts).
   * Uses a virtual code (`@attack`), so remapped keys and the shared-key pairs stay untouched.
   */
  press(a: Action, down: boolean, edge = true): void {
    if (down && edge) this.cancelledActions.delete(a);
    this.simulate(virtualCode(a), down, edge);
  }

  /** Cancel virtual holds and undelivered taps when the touch overlay stops accepting input. */
  releaseVirtual(actions?: readonly Action[]): void {
    for (const action of actions ?? Object.keys(this.bindings) as Action[]) {
      const code = virtualCode(action);
      if (this.down.has(code) && !this.bindings[action].some((binding) => this.down.has(binding))) {
        this.cancelledActions.add(action);
      }
      this.down.delete(code);
      this.pressedCodes.delete(code);
      this.shiftedCodes.delete(code);
    }
    if (!actions) this.touchStickActive = false;
  }

  /** Queue camera zoom in wheel notches, including virtual touch controls. */
  addWheel(notches: number): void {
    this.wheel += notches;
  }

  /**
   * Touch mode (src/ui/touch.ts): no pointer lock is ever requested — look comes from drags via
   * `addLook`, and the pause menu from its button.
   */
  touchMode = false;
  /** A finger owns the floating movement stick, including while it is in the dead zone. */
  touchStickActive = false;

  /** Inject mouse-look movement (pixels) as if it came from `movementX/Y` under pointer lock (bullet-time pilot). */
  addLook(dx: number, dy: number): void {
    this.mdx += dx;
    this.mdy += dy;
  }

  dispose(): void {
    for (const [t, type, fn] of this.listeners) t.removeEventListener(type, fn);
  }
}

const virtualCodes = Object.fromEntries(Object.keys(DEFAULT_BINDINGS).map((action) => [action, `@${action}`])) as Record<Action, string>;

/** Binding-independent code shared by the touch layer and fixed-step polls. */
export function virtualCode(a: Action): string {
  return virtualCodes[a];
}

export function isTyping(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  if (!el || !el.tagName) return false;
  return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable;
}
