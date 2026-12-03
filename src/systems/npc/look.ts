/**
 * How a placed NPC is drawn (pure, no three.js; tests/npc-look.test.ts).
 *
 * People are solid: whoever the player meets stands in the player's own time (Marlene today, the
 * court in 1789), lit and opaque like the tour group. A ghost is a deliberate effect that a
 * placement asks for by name (`look: 'ghost'`: the old Pikeur who waits at the kennel today,
 * story beat k4_13) and is the only look with the kneeling pose.
 *
 * A solid figure dithers in when it appears and out when it leaves (`fadeToward`, a third of a
 * second on game time). The fade ends at exactly 0 or 1, so between the two a person is fully
 * opaque. Far from the camera the body is not drawn at all (`drawnAt`, the people contract's
 * limits), and neither is one at the third-person lens or between it and the character
 * (`lensDistance`, `lensFade`).
 */
import { PEOPLE_LOD } from '../people/types';

export type FigureLook = 'solid' | 'ghost';

/** The look of a placement: a ghost only when it asks for one. */
export function figureLook(p: { look?: FigureLook | undefined }): FigureLook {
  return p.look === 'ghost' ? 'ghost' : 'solid';
}

/** Does this placement kneel? Only a ghost has the pose (the procedural figure folds its legs). */
export function kneels(p: { pose?: string | undefined; look?: FigureLook | undefined }): boolean {
  return p.pose === 'kneel' && figureLook(p) === 'ghost';
}

/**
 * A placement from a save: one written before placements had a look kneels without one, and the
 * kneeling figure was always a ghost (the Pikeur of k4_13). Returns the placement, corrected in place.
 */
export function loadedPlacement<P extends { pose?: string | undefined; look?: FigureLook | undefined }>(p: P): P {
  if (p.pose === 'kneel' && p.look === undefined) p.look = 'ghost';
  return p;
}

/** Seconds a solid figure takes to dither in or out. */
export const SOLID_FADE_S = 0.35;

/**
 * One frame of a solid figure's fade: linear toward `target` (0 or 1) and never past it. A frame
 * without game time (pause, bullet time) or a bad `dt` leaves it where it is.
 */
export function fadeToward(alpha: number, target: number, dt: number, seconds = SOLID_FADE_S): number {
  if (!Number.isFinite(alpha)) return target;
  if (!(dt > 0) || !Number.isFinite(dt)) return alpha;
  const step = dt / seconds;
  return target > alpha ? Math.min(target, alpha + step) : Math.max(target, alpha - step);
}

/**
 * Lens fade of a solid person, over the distance `lensDistance` gives (m): gone inside NEAR, whole
 * beyond FAR. `ghost` is what is left inside NEAR: nothing. A body the lens is pressed against, or
 * one standing between the lens and the character, is as big as the frame, and a dithered body
 * that size is a screen of noise, not a person (round sixteen, real GPU: a visitor's ghost filled
 * the left third of the picture for the whole stop at the Quelle). The band between the two is
 * half a metre: a walker of the next file keeps a steady 1.5 m from the lens for whole legs, and a
 * wider band left him speckled all that way. `short` and `taper` shape the sight line: it ends
 * `short` m before the character, and its reach shrinks to `taper` there.
 */
export const LENS_FADE = { near: 1.0, far: 1.5, ghost: 0, short: 1.0, taper: 0.5 } as const;

type P3 = { x: number; y: number; z: number };

/**
 * How far (m) a standing body is from the third-person sight line, for `lensFade`: the distance
 * from the body's axis (`feet` up to `feet.y + height`) to the line from the lens towards the
 * character's chest. At the lens that is the plain distance to the body (to the legs of a person
 * standing uphill of the camera as much as to the chest of one beside it). Along the line the
 * reach narrows (a metre at the lens, half a metre near the character) and the line stops
 * `LENS_FADE.short` m before the character, so whoever stands next to the character, or beyond
 * it, stays whole: the person the player walks up to never fades. Without a `chest` only the
 * lens counts. Not finite: Infinity (drawn whole).
 */
export function lensDistance(lens: P3, chest: P3 | null | undefined, feet: P3, height: number): number {
  const top = feet.y + Math.max(0, height);
  let px = lens.x;
  let py = lens.y;
  let pz = lens.z;
  let k = 0;
  if (chest) {
    const dx = chest.x - lens.x;
    const dz = chest.z - lens.z;
    const L = Math.hypot(dx, dz);
    const reach = L - LENS_FADE.short;
    if (reach > 0) {
      const along = Math.min(reach, Math.max(0, ((feet.x - lens.x) * dx + (feet.z - lens.z) * dz) / L));
      px += (dx / L) * along;
      pz += (dz / L) * along;
      py += ((chest.y - lens.y) * along) / L;
      k = along / reach;
    }
  }
  const dy = Math.max(0, feet.y - py, py - top);
  const d = Math.hypot(feet.x - px, dy, feet.z - pz) / (1 - (1 - LENS_FADE.taper) * k);
  return Number.isFinite(d) ? d : Infinity;
}

/**
 * How much of a solid person is drawn for its distance to the sight line (1 = whole, 0 = not at
 * all): a walker or a speaker the camera presses against, or who steps between the lens and the
 * character, dithers away instead of filling the frame (round thirteen R13-8, round sixteen).
 * Unknown distance: whole.
 */
export function lensFade(lens: number | undefined, ghost: number = LENS_FADE.ghost): number {
  if (lens === undefined || !Number.isFinite(lens)) return 1;
  const t = Math.min(1, Math.max(0, (lens - LENS_FADE.near) / (LENS_FADE.far - LENS_FADE.near)));
  return ghost + (1 - ghost) * t * t * (3 - 2 * t);
}

/**
 * What stays of a watcher (a placement with `watch`: the guards of the stealth stretches) at the
 * lens or in the sight line: a ghost, never nothing. A guard the player cannot see is unfair, as an
 * enemy would be (combat/visuals.ts keeps an enemy in the way at 0.3 for the same reason).
 */
export const WATCHER_LENS_GHOST = 0.3;

/**
 * The sight-line distance a figure's fade reads (`FigureFrame.lens`), or undefined (drawn whole): only the
 * third-person rig's own lens crowds the frame. Not in first person, not under a cut-scene camera,
 * not for the conversation partner, and not in photo mode, where the lens is at the player's eyes
 * and a person at arm's length is the picture (review of round thirteen R13-8).
 */
export function lensFor(lens: number, view: { thirdPerson: boolean; photo: boolean; cutscene: boolean; partner: boolean }): number | undefined {
  return view.thirdPerson && !view.photo && !view.cutscene && !view.partner ? lens : undefined;
}

/**
 * Is a solid body drawn at this distance from the camera (m)? Hidden beyond the people draw limit,
 * back a little inside it, so a figure at the limit does not flicker.
 */
export function drawnAt(dist: number, was: boolean): boolean {
  if (!Number.isFinite(dist)) return true;
  return dist <= (was ? PEOPLE_LOD.drawLimit : PEOPLE_LOD.drawLimit - PEOPLE_LOD.drawReturnMargin);
}
