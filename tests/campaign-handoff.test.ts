import { expect, it } from 'vitest';
import { handoffProgress } from '../e2e/helpers/campaign-handoff';
import { normalizeCampaignSave } from '../scripts/dev/update-campaign-handoffs';
import { createInitialState, deserializeState } from '../src/core/state';
import { createStorySlice } from '../src/systems/story/engine';

it('compares durable handoff state independently of clocks and detects stale progression', () => {
  const state = createInitialState();
  state.systems.story = { ...createStorySlice(), active: true, chapter: 'k2', beat: 'k2_0', name: 'Mara', completed: ['tour', 'k1'] };
  state.meta.savedAt = '2026-11-30T12:00:00.000Z';
  state.inventory.clues = ['b', 'a'];
  const raw = normalizeCampaignSave(JSON.stringify(state), 'k2');
  const saved = deserializeState(raw);
  expect(saved.meta.savedAt).toBe('2000-01-01T00:00:00.000Z');
  saved.inventory.clues.reverse();
  saved.meta.playSeconds += 12;
  expect(handoffProgress(saved)).toEqual(handoffProgress(state));
  saved.inventory.clues.pop();
  expect(handoffProgress(saved)).not.toEqual(handoffProgress(state));
  state.systems.story.completed.pop();
  expect(() => normalizeCampaignSave(JSON.stringify(state), 'k2')).toThrow(/missing natural campaign completions/);
});
