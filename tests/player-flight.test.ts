import { afterEach, expect, it, vi } from 'vitest';
import { playerFixture } from './player-fixture';

afterEach(() => vi.unstubAllGlobals());

it('holds the spirit view in place while movement is frozen and resumes the climb afterward', () => {
  const { player, input, step } = playerFixture();
  player.setFlying(true);
  input.press('forward', true);
  input.press('sprint', true);
  step(45);
  const before = player.position.clone();
  expect(before.z).toBeLessThan(-40);
  player.frozen = true;
  input.press('up', true);
  input.addLook(20, 10);
  player.look();
  expect(player.yaw).toBeCloseTo(-0.044);
  expect(player.pitch).toBeCloseTo(-0.022);
  step(90);
  input.press('forward', false);
  input.press('sprint', false);
  input.press('up', false);
  step(90);
  expect(player.position.toArray()).toEqual(before.toArray());
  expect(player.stats.speed).toBe(0);
  expect(player.flying).toBe(true);
  player.frozen = false;
  step();
  expect.soft(player.position.x).toBe(before.x);
  expect.soft(player.position.z).toBe(before.z);
  expect.soft(player.position.y).toBeGreaterThan(before.y);
  step(120);
  expect.soft(player.position.x).toBe(before.x);
  expect(player.position.z).toBe(before.z);
});

it('a wake from a knockout opens on a level view and keeps the chosen zoom (round thirteen R13-9)', async () => {
  const { PITCH_REST_3P, ZOOM_MAX } = await import('../src/player/camera');
  const { player, events } = playerFixture();
  type Smoothed = { zoom: number; distance: number; pull: number; lift: number; bodyLift: number; rise: number; crane: number; enemyLift: number; tilt: number };
  const rig = (player as unknown as { rig: Smoothed }).rig;
  player.pitch = 0.55;
  rig.zoom = ZOOM_MAX;
  rig.distance = 7;
  // a fight's pull-back and lift and a head-keeping tilt still in the smoothing
  Object.assign(rig, { pull: 2, lift: 1.5, bodyLift: 1, rise: 0.4, crane: 0.6, enemyLift: 0.8, tilt: -0.5 });
  player.resetView();
  expect(player.pitch).toBe(PITCH_REST_3P);
  // the player's own boom length survives the knockout
  expect(rig.zoom).toBe(ZOOM_MAX);
  expect(rig.distance).toBe(0);
  // nothing left over that would tip the lens up and down at the head
  for (const k of ['pull', 'lift', 'bodyLift', 'rise', 'crane', 'enemyLift', 'tilt'] as const) expect(rig[k], k).toBe(0);
  expect(events).toBeTruthy();
});
