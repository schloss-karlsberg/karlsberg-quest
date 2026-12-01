import { expect, it } from 'vitest';
import { clearWakeSpot, spotClear, type TrunksNear } from '../src/systems/story/wakeSpot';

const forest = (trees: [number, number, number][]): TrunksNear => (x, z, r, fn) => {
  for (const [tx, tz, tr] of trees) if (Math.hypot(tx - x, tz - z) <= r + tr) fn(tx, tz, tr, 12);
};

it('keeps an authored wake spot that is clear of trunks', () => {
  expect(clearWakeSpot(forest([[20, 20, 0.5]]), 0, 0, 0)).toEqual({ x: 0, z: 0 });
  expect(clearWakeSpot(undefined, 3, 4, 0)).toEqual({ x: 3, z: 4 });
});

it('moves a wake off a trunk and out of a trunk behind the player, where the camera boom goes (round 14 R14-11)', () => {
  // a trunk right on the spot
  const onSpot = forest([[0.3, 0, 0.6]]);
  expect(spotClear(onSpot, 0, 0, 0)).toBe(false);
  const a = clearWakeSpot(onSpot, 0, 0, 0);
  expect(spotClear(onSpot, a.x, a.z, 0)).toBe(true);
  expect(Math.hypot(a.x, a.z)).toBeLessThanOrEqual(3.01);
  // yaw 0 looks along −z: the boom trails towards +z, a trunk 2 m behind blocks it
  const behind = forest([[0, 2, 0.5]]);
  expect(spotClear(behind, 0, 0, 0)).toBe(false);
  expect(spotClear(behind, 0, 0, 180)).toBe(true);
  const b = clearWakeSpot(behind, 0, 0, 0);
  expect(spotClear(behind, b.x, b.z, 0)).toBe(true);
});

it('does not step off a trunk into a wall or building', () => {
  const onSpot = forest([[0.3, 0, 0.6]]);
  // everything east of x = −0.5 is a building except the authored spot itself
  const solid = (x: number) => x > -0.5;
  const a = clearWakeSpot(onSpot, 0, 0, 0, solid);
  expect(solid(a.x)).toBe(false);
  expect(spotClear(onSpot, a.x, a.z, 0)).toBe(true);
});
