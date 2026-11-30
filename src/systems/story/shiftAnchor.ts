import { isEra, type Era } from '../../core/era';
import type { FlagValue } from './types';

export interface ShiftAnchor {
  to: Era;
  point: { x: number; z: number } | null;
  r: number;
}

/** The saved shift flags are the authority for both the Q action and its navigation lead. */
export function shiftAnchor(flags: Readonly<Record<string, FlagValue>>): ShiftAnchor | null {
  const to = flags['shift.target'];
  if (flags['shift.allowed'] !== true || !isEra(to)) return null;
  const x = Number(flags['shift.x']);
  const z = Number(flags['shift.z']);
  return { to, point: Number.isFinite(x) && Number.isFinite(z) ? { x, z } : null, r: Number(flags['shift.r']) || 30 };
}

export function anchorInRange(anchor: ShiftAnchor, from: { x: number; z: number }): boolean {
  const p = anchor.point;
  return !p || Math.hypot(from.x - p.x, from.z - p.z) <= anchor.r;
}

/** An authored crossing that returns in place, distinct from the hold to go home. */
export function inPlaceReturn(flags: Readonly<Record<string, FlagValue>>, era: Era): ShiftAnchor | null {
  const anchor = era === 'today' ? null : shiftAnchor(flags);
  return anchor?.to === 'today' ? anchor : null;
}

/** Authored instructions name the default key, before display maps it to the current input. */
export function isReturnHold(text: string): boolean {
  return /\bQ halten\b/.test(text);
}
