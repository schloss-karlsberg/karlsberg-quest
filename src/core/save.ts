import type { EventBus } from './events';
import { type GameState, type GameStateStore, Store, deserializeState, serializeState } from './state';
import { migrateSurveyBindings, yieldNewDefaults } from '../player/input';

/** All localStorage keys of this game start with this prefix (shared origin with the explorer). */
export const STORAGE_PREFIX = 'kq.';
export const SAVE_KEY = (slot: string) => `${STORAGE_PREFIX}save.v1.${slot}`;
export const SETTINGS_KEY = `${STORAGE_PREFIX}settings.v1`;
/** 1: survey keys moved to the number row. 2: `throw` on F (a custom key on F keeps it). */
const BINDINGS_VERSION = 2;
const AUTOSAVE_FAILURE_BACKOFF_MS = 1000;

/** The subset of the Web Storage API we use (lets tests inject a Map-backed fake). */
export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export class MemoryStorage implements KeyValueStorage {
  readonly map = new Map<string, string>();
  getItem(k: string) {
    return this.map.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.map.set(k, v);
  }
  removeItem(k: string) {
    this.map.delete(k);
  }
}

export function defaultStorage(): KeyValueStorage {
  try {
    const storage = globalThis.localStorage;
    if (storage) return storage;
  } catch {
    // The getter itself can throw when browser storage is blocked.
  }
  const unavailable = () => { throw new Error('Browser storage unavailable'); };
  return { getItem: unavailable, setItem: unavailable, removeItem: unavailable };
}

export type GraphicsLevel = 'low' | 'medium' | 'high';

export interface Settings {
  mouseSensitivity: number; // 0.2 .. 3, 1 = default
  invertY: boolean;
  /** Invert horizontal mouse look. */
  invertX: boolean;
  gentleMode: boolean;
  /** Show the local map in the HUD. */
  minimap: boolean;
  reducedMotion: boolean;
  /**
   * No bright full-screen flashes (era-shift brass flash, fire collapse flashes, flicker). Read by
   * every system that flashes; the post pass also scales `uFlash` down (render/post.ts).
   */
  reducedFlash: boolean;
  /** High-contrast HUD: solid backings, larger crosshair, thicker outlines (CSS `html[data-kq-contrast]`). */
  highContrast: boolean;
  /** Colour-blind safe palettes for the relief scan (blue ↔ orange instead of blue ↔ red). */
  colorblind: boolean;
  subtitleSize: 's' | 'm' | 'l' | 'xl';
  /** Opacity of the subtitle backing 0..1. */
  subtitleBg: number;
  /** Sound captions (default on in new and older saves). */
  subtitles?: boolean;
  volume: { master: number; music: number; sfx: number; ambience: number; voice: number };
  fov: number;
  /**
   * Camera (docs/ACTION-RPG.md §3): 'third' = over-the-shoulder action camera with the player in
   * view (default since playtest round 8), 'first' = the old first-person view with the staff.
   */
  cameraMode: 'third' | 'first';
  /** Third-person boom length the player zoomed to with the wheel (m). */
  cameraZoom: number;
  /** Graphics preset (render/quality.ts). Unset = 'high' with auto-downgrade. */
  graphics?: GraphicsLevel;
  /** Render resolution scale of the 3D scene, 0.5 .. 1 (UI stays sharp). */
  resolutionScale: number;
  /** „Bildrate“: frames per second at most, 30 / 60 / 0 = unbegrenzt (core/loop.ts `frameCap`). */
  fpsCap: number;
  /** „Energiesparen“: 30 fps, pixel ratio ≤ 1, no AO, no water reflection (render/quality.ts `POWER_SAVE`). */
  powerSave: boolean;
  /** The one-time battery hint („Energiesparen“ toast) was shown. */
  powerHint?: boolean;
  /** Lower the preset by itself when the frame time stays high. */
  autoQuality: boolean;
  /** Show the performance overlay (also F3). */
  perfHud: boolean;
  /** Remapped actions: key codes that replace the default keys of that action (player/input.ts `effectiveBindings`). */
  bindings: Record<string, string[]>;
}

export function prefersReducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function defaultSettings(): Settings {
  const reduced = prefersReducedMotion();
  return {
    mouseSensitivity: 1,
    invertY: false,
    gentleMode: false,
    minimap: true,
    invertX: false,
    reducedMotion: reduced,
    reducedFlash: reduced,
    highContrast: typeof matchMedia === 'function' && matchMedia('(prefers-contrast: more)').matches,
    colorblind: false,
    subtitleSize: 'm',
    subtitleBg: 0.62,
    volume: { master: 0.8, music: 0.7, sfx: 0.9, ambience: 0.8, voice: 0.9 },
    fov: 80,
    cameraMode: 'third',
    cameraZoom: 3.6,
    resolutionScale: 1,
    fpsCap: 60,
    powerSave: false,
    autoQuality: true,
    perfHud: false,
    bindings: {},
  };
}

export class SettingsStore extends Store<Settings> {
  constructor(storage: KeyValueStorage, persist = true) {
    const base = defaultSettings();
    let loaded: Partial<Settings> & { bindingsVersion?: number } = {};
    try {
      const raw = storage.getItem(SETTINGS_KEY);
      if (raw) loaded = (JSON.parse(raw) as typeof loaded | null) ?? {};
    } catch {
      /* ignore corrupt settings */
    }
    const { bindingsVersion, ...settings } = loaded;
    const savedBindings = settings.bindings ?? {};
    const version = bindingsVersion ?? 0;
    let bindings = version < 1 ? migrateSurveyBindings(savedBindings) : { ...savedBindings };
    if (version < 2) bindings = yieldNewDefaults(bindings);
    bindings = yieldNewDefaults(bindings, ['say']);
    super({ ...base, ...settings, volume: { ...base.volume, ...settings.volume }, bindings });
    if (!persist) return;
    this.subscribe((s) => {
      try {
        storage.setItem(SETTINGS_KEY, JSON.stringify({ ...s, bindingsVersion: BINDINGS_VERSION }));
      } catch {
        /* quota */
      }
    });
  }
}

type SaveAvailability = 'empty' | 'readable' | 'unreadable' | 'unavailable';
type SlotRead =
  | { status: 'empty' | 'unavailable' }
  | { status: 'readable'; state: GameState }
  | { status: 'unreadable'; error: unknown };

/**
 * Save slots in localStorage. `autosave(reason)` is the API features call at meaningful moments
 * (era shift, clue confirmed); it is throttled so it can be called freely.
 */
export class SaveManager {
  private lastAuto = -Infinity;
  private autoWriteFailures = 0;
  private nextAutoAttempt = -Infinity;
  /** Minimum ms between successful autosaves (forced autosaves ignore it). */
  minIntervalMs = 5000;
  /** Disable all writes (e.g. e2e screenshots, `?nosave`). */
  enabled = true;
  /** Copy the live player pose immediately before serializing, including between fixed steps. */
  capturePlayer?: (player: GameState['player']) => void;
  /** Keep the warning visible on returning to the title, until a write succeeds. */
  storageUnavailable = false;
  private warnedOnWrite = false;
  private readonly unreadSlots = new Set<string>();
  /** Reasons that hold autosaves back (a cinematic plays); see `hold`. */
  private readonly holds = new Map<string, boolean>();
  /** An autosave asked for while held: written when the last hold ends. */
  private heldReason: { reason: string; force: boolean } | null = null;
  /** The latest forced checkpoint awaiting a successful write. */
  private retryReason: string | null = null;

  constructor(
    private readonly store: GameStateStore,
    private readonly storage: KeyValueStorage,
    private readonly events?: EventBus,
    private readonly wallNow: () => number = () => Date.now(),
    private readonly elapsedNow: () => number = () => performance.now(),
  ) {}

  has(slot = 'auto'): boolean {
    return this.readRaw(slot) !== null;
  }

  /** Read a slot's exact stored bytes, including unreadable saves. */
  readRaw(slot = 'auto'): string | null {
    try {
      return this.readSlotBytes(slot);
    } catch {
      return null;
    }
  }

  /** Check a slot without changing the game state or stored bytes. */
  availability(slot = 'auto'): SaveAvailability {
    return this.read(slot).status;
  }

  save(slot = 'auto', reason = 'manual'): boolean {
    return this.write(slot, reason);
  }

  private write(slot: string, reason: string, autoTime?: number): boolean {
    if (!this.enabled) return false;
    const s = this.store.mutable;
    const savedAt = new Date(this.wallNow()).toISOString();
    try {
      // A failed read cannot grant permission to replace an occupied slot.
      if (this.unreadSlots.has(slot) && this.storage.getItem(SAVE_KEY(slot)) !== null) {
        throw new Error('The previous slot could not be inspected');
      }
      const player = { ...s.player };
      this.capturePlayer?.(player);
      const bytes = serializeState({ ...s, player, meta: { ...s.meta, savedAt } });
      // Web Storage replaces a single key atomically, including on quota failure.
      this.storage.setItem(SAVE_KEY(slot), bytes);
    } catch (err) {
      if (autoTime !== undefined) {
        this.autoWriteFailures++;
        if (this.autoWriteFailures >= 2) this.nextAutoAttempt = autoTime + AUTOSAVE_FAILURE_BACKOFF_MS;
      }
      this.storageUnavailable = true;
      console.warn('[save] write failed', err);
      if (!this.warnedOnWrite || reason === 'manual') this.events?.emit('save:unavailable', {});
      this.warnedOnWrite = true;
      return false;
    }
    this.storageUnavailable = false;
    this.warnedOnWrite = false;
    this.unreadSlots.delete(slot);
    s.meta.savedAt = savedAt;
    if (slot === 'auto' && !this.held) this.retryReason = null;
    if (autoTime !== undefined) {
      this.lastAuto = autoTime;
      this.autoWriteFailures = 0;
      this.nextAutoAttempt = -Infinity;
    }
    this.events?.emit('save:written', { slot, reason });
    return true;
  }

  /**
   * Defer autosaves until the last hold ends. Scene holds checkpoint the settled state even when
   * the ordinary throttle is active. Synchronous batches can keep the caller's original throttle.
   */
  hold(reason: string, on: boolean, checkpointAfter = true): void {
    if (on) {
      this.holds.set(reason, checkpointAfter);
      return;
    }
    if (!this.holds.delete(reason) || this.holds.size > 0 || this.heldReason === null) return;
    const pending = this.heldReason;
    this.heldReason = null;
    this.autosave(pending.reason, pending.force);
  }

  get held(): boolean {
    return this.holds.size > 0;
  }

  /** Throttled save to the 'auto' slot. Returns true if written. */
  autosave(reason: string, force = false): boolean {
    return this.checkpoint(reason, force);
  }

  /** Give tab hide or return to title one write attempt even during backoff. */
  flushAutosave(reason: string): boolean {
    // A saved cinematic ID is already a completion marker that Continue can consume.
    // Navigation can checkpoint it, provided there is no crossing or knockout in progress.
    if (this.enabled && this.holds.size === 1 && this.holds.has('cinematic') &&
        this.store.state.systems.cinematic?.playing &&
        (reason === 'hidden' || reason === 'pagehide' || reason === 'title')) {
      return this.write('auto', reason, this.elapsedNow());
    }
    return this.checkpoint(reason, true, true);
  }

  /** Retry a pending forced checkpoint from the game loop, subject to backoff and holds. */
  retryAutosave(): void {
    if (this.retryReason !== null && !this.held) this.autosave(this.retryReason, true);
  }

  private checkpoint(reason: string, force: boolean, flush = false): boolean {
    if (!this.enabled) return false;
    if (this.held) {
      this.heldReason = {
        reason,
        force: force || this.heldReason?.force === true || [...this.holds.values()].includes(true),
      };
      return false;
    }
    if (force) this.retryReason = reason;
    const t = this.elapsedNow();
    if (!flush && t < this.nextAutoAttempt) return false;
    if (!force && t - this.lastAuto < this.minIntervalMs) return false;
    return this.write('auto', reason, t);
  }

  /** Load a slot into the store. Returns false when the slot is empty or unreadable. */
  load(slot = 'auto'): boolean {
    const result = this.read(slot);
    if (result.status !== 'readable') {
      if (result.status === 'unreadable') console.warn('[save] unreadable save, ignoring', result.error);
      return false;
    }
    this.clearPendingAutosaves();
    this.store.replace(result.state, 'load');
    this.events?.emit('save:loaded', { slot });
    return true;
  }

  /** Read a slot without loading it (null when empty or unreadable). */
  peek(slot = 'auto'): GameState | null {
    const result = this.read(slot);
    return result.status === 'readable' ? result.state : null;
  }

  private readSlotBytes(slot: string): string | null {
    try {
      const raw = this.storage.getItem(SAVE_KEY(slot));
      this.unreadSlots.delete(slot);
      return raw;
    } catch (error) {
      this.unreadSlots.add(slot);
      this.storageUnavailable = true;
      throw error;
    }
  }

  private read(slot: string): SlotRead {
    let raw: string | null;
    try {
      raw = this.readSlotBytes(slot);
    } catch {
      return { status: 'unavailable' };
    }
    if (raw === null) return { status: 'empty' };
    try {
      return { status: 'readable', state: deserializeState(raw) };
    } catch (error) {
      return { status: 'unreadable', error };
    }
  }

  clearPendingAutosaves(): void {
    this.heldReason = null;
    this.retryReason = null;
  }

  delete(slot = 'auto'): void {
    if (this.enabled) {
      try {
        this.storage.removeItem(SAVE_KEY(slot));
        this.unreadSlots.delete(slot);
      } catch {
        this.storageUnavailable = true;
        this.events?.emit('save:unavailable', {});
      }
    }
    if (slot === 'auto') this.clearPendingAutosaves();
  }
}
