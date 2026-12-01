/**
 * A wake spot clear of tree trunks (round 14, R14-11): after a knockout the player came to pressed
 * against a trunk at the Quelle, with the camera inside the bark looking down at the backpack.
 * The authored spot is kept when the player and the boom behind them are clear; else the nearest
 * clear spot on two rings around it (1.5 m, 3 m), facing the same way.
 */
export type TrunksNear = (x: number, z: number, r: number, fn: (tx: number, tz: number, tr: number, top: number) => void) => void;

/** Room around the player's body and along the boom (m beyond the trunk's radius). */
const BODY_CLEAR = 0.7;
const BOOM_CLEAR = 0.4;
/** The boom length checked behind the player (the default third-person distance and a little more). */
const BOOM = 3.6;
const RINGS = [1.5, 3];
const DIRS = 8;

function blocked(trunks: TrunksNear, x: number, z: number, clear: number): boolean {
  let hit = false;
  trunks(x, z, clear + 1.5, (tx, tz, tr) => {
    if (!hit && Math.hypot(tx - x, tz - z) < tr + clear) hit = true;
  });
  return hit;
}

/** `yawDeg` as the story's teleport takes it: the camera looks along (sin, −cos), the boom trails behind. */
export function spotClear(trunks: TrunksNear, x: number, z: number, yawDeg: number): boolean {
  if (blocked(trunks, x, z, BODY_CLEAR)) return false;
  const a = (yawDeg * Math.PI) / 180;
  const bx = -Math.sin(a);
  const bz = Math.cos(a);
  for (let t = 0.8; t <= BOOM; t += 0.4) if (blocked(trunks, x + bx * t, z + bz * t, BOOM_CLEAR)) return false;
  return true;
}

/**
 * `solid` (optional) says whether the player's body would stand in a wall or building there: a
 * spot moved off a trunk must not land in one (the authored spot itself is trusted).
 */
export function clearWakeSpot(trunks: TrunksNear | undefined, x: number, z: number, yawDeg: number, solid?: (x: number, z: number) => boolean): { x: number; z: number } {
  if (!trunks || spotClear(trunks, x, z, yawDeg)) return { x, z };
  for (const r of RINGS) {
    for (let i = 0; i < DIRS; i++) {
      const a = (i / DIRS) * Math.PI * 2;
      const cx = x + Math.cos(a) * r;
      const cz = z + Math.sin(a) * r;
      if (spotClear(trunks, cx, cz, yawDeg) && !solid?.(cx, cz)) return { x: cx, z: cz };
    }
  }
  return { x, z };
}
