import { expect, it } from 'vitest';
import { TalentChipClock } from '../src/systems/progression/hud';
import { createProgressionSlice, ProgressionCore } from '../src/systems/progression/logic';
import { itemDef } from '../src/rpg/items';

it('reminds the player about an unspent point after thirty hidden seconds and gives it five visible seconds', () => {
  const state = createProgressionSlice();
  const progression = new ProgressionCore(() => state, { item: itemDef, emit() {}, setMembers: () => [], statOptions: () => ({}), setLevelFlag() {} });
  progression.grantXp(150, 'test');
  const clock = new TalentChipClock();
  const tick = (seconds: number, visible: boolean) => clock.update(seconds, state.points, visible);
  expect(state.points).toBe(1);
  expect(tick(30, false)).toBe(false);
  expect(tick(0, false)).toBe(false);
  expect(tick(0.25, false)).toBe(true);
  expect(tick(2, true)).toBe(true);
  // A new interaction hides the chip and starts the five-second reminder window again.
  expect(tick(0.25, false)).toBe(true);
  expect(tick(4.75, true)).toBe(true);
  expect(tick(0.25, true)).toBe(false);
  expect(tick(29, false)).toBe(false);
  state.points = 0;
  expect(tick(2, false)).toBe(false);
});
