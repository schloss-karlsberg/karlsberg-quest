import { expect, it } from 'vitest';
import { handoffProgress } from '../e2e/helpers/campaign-handoff';
import { createInitialState, deserializeState, serializeState } from '../src/core/state';
import { createProgressionSlice } from '../src/systems/progression/logic';
import { createStorySlice } from '../src/systems/story/engine';

it('compares durable handoff state independently of clocks and detects stale progression', () => {
  const state = createInitialState();
  state.systems.story = { ...createStorySlice(), active: true, chapter: 'k2', beat: 'k2_0', name: 'Mara', completed: ['tour', 'k1'] };
  state.meta.savedAt = '2026-11-30T12:00:00.000Z';
  state.inventory.clues = ['b', 'a'];
  state.systems.progression = { ...createProgressionSlice(), xp: 2150, points: 3, inventory: { 'item.balsam': 2 } };
  state.flags['choice.k3.objekt'] = 'uhr';
  const saved = deserializeState(serializeState(state));
  saved.meta.playSeconds += 12;
  expect(handoffProgress(saved)).toEqual(handoffProgress(state));

  saved.systems.progression!.xp -= 1;
  saved.systems.progression!.inventory['item.balsam'] = 1;
  saved.flags['choice.k3.objekt'] = 'nichts';
  expect(handoffProgress(saved)).toMatchObject({
    choices: { 'choice.k3.objekt': 'nichts' },
    progression: { xp: 2149, points: 3, inventory: { 'item.balsam': 1 } },
  });
  expect(handoffProgress(saved)).not.toEqual(handoffProgress(state));
});
