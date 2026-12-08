/**
 * Chapter meters (pure, unit-tested). The story's `meter` action keeps one `MeterState` per id in
 * the story slice. Three ids wrap other features' timers (the value only mirrors them):
 *   oil       → hunt's lantern (threat:configure seconds + lantern:request; value = 1 − oil)
 *   smoke     → fx fire threat (smoke meter; full = player:caught by 'fire')
 *   vergessen → fx oblivion threat (Steinfraß; value = oblivion:progress)
 * Every other id is a story gauge that fills over `seconds` of GAME time (never wall-clock), only
 * in its era, not during echoes / conversations, faster while standing still (`still`).
 * Gentle mode +50 % time, Rauhnacht −30 % (bible chapter headers).
 */
import type { MeterState } from './engine';
import type { StoryFile } from './types';

export const WRAPPED_METERS = ['oil', 'smoke', 'vergessen'] as const;
export type WrappedMeter = (typeof WRAPPED_METERS)[number];

export function isWrapped(id: string): id is WrappedMeter {
  return (WRAPPED_METERS as readonly string[]).includes(id);
}

export interface MeterMode {
  gentle: boolean;
  rauhnacht: boolean;
}

export function meterSeconds(m: Pick<MeterState, 'seconds'>, mode: MeterMode): number {
  return Math.max(1, m.seconds) * (mode.gentle ? 1.5 : 1) * (mode.rauhnacht ? 0.7 : 1);
}

export interface MeterTick extends MeterMode {
  era: string;
  /** Player stands still (speed < 0.3 m/s for a moment). */
  still: boolean;
  /** Echo, conversation or curtain: the meter waits. */
  hold: boolean;
}

/** Advance a story gauge; returns true exactly once when it becomes full. */
export function tickMeter(m: MeterState, dt: number, e: MeterTick): boolean {
  if (isWrapped(m.id) || m.done) return false;
  if (m.era && m.era !== e.era) return false;
  if (e.hold || dt <= 0) return false;
  const rate = (e.still ? Math.max(1, m.still ?? 1) : 1) / meterSeconds(m, e);
  m.value = Math.min(1, m.value + dt * rate);
  if (m.value >= 1) {
    m.done = true;
    return true;
  }
  return false;
}

/** Push a gauge back (remembering, a found clue …). */
export function relieve(m: MeterState, amount: number): void {
  if (isWrapped(m.id)) return;
  m.value = Math.max(0, m.value - amount);
  if (m.value < 1) m.done = false;
}

export function newMeter(id: string, o: Partial<MeterState> & { seconds?: number }): MeterState {
  const m: MeterState = { id, value: 0, seconds: o.seconds ?? 90, full: o.full ?? 'return' };
  if (o.label !== undefined) m.label = o.label;
  if (o.text !== undefined) m.text = o.text;
  if (o.lossless !== undefined) m.lossless = o.lossless;
  if (o.still !== undefined) m.still = o.still;
  if (o.era !== undefined) m.era = o.era;
  return m;
}

/**
 * The ids of the gauges some `meter` action of these chapters marks `prominent` (shown as a chip
 * at the top centre). Read from the content, not kept with the running gauge: the save format
 * stays as it is, and a gauge loaded from a save is a chip from its first frame.
 */
export function prominentMeters(files: readonly StoryFile[]): Set<string> {
  const out = new Set<string>();
  const visit = (node: unknown): void => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (const child of node) visit(child);
      return;
    }
    const o = node as Record<string, unknown>;
    if (o.do === 'meter' && o.prominent === true && typeof o.id === 'string') out.add(o.id);
    for (const child of Object.values(o)) visit(child);
  };
  for (const file of files) visit(file.beats), visit(file.on), visit(file.leave);
  return out;
}

/** Seconds left on a story gauge at its plain rate (the chip's number). */
export function meterLeft(m: Pick<MeterState, 'seconds' | 'value'>, mode: MeterMode): number {
  return Math.max(0, 1 - m.value) * meterSeconds(m, mode);
}
