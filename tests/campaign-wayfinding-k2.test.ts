import { expect, it } from 'vitest';
import type { StoryFile } from '../src/systems/story/types';
import quests from '../content/quests/02-kapitel-2.quests.json';
import story from '../content/story/02-kapitel-2.story.json';
import { expectWalk, grounds } from './campaign-wayfinding-fixture';
import { checkQuestLegs } from './campaign-wayfinding-quest-legs';

checkQuestLegs(quests, story);

it('walks back from the dam to Landremont’s missed memory', { timeout: 20000 }, () => {
  const w = grounds('1793-02', false);
  const beat = (story as StoryFile).beats.find((b) => b.id === 'k2_11')!;
  const recovery = beat.on!.find((r) => r.id === 'k2_11-erinnerung')!.do[0]!;
  expect(recovery.do).toBe('objective');
  if (recovery.do !== 'objective') throw new Error('Missing recovery objective');
  expectWalk(w, { x: 819, z: -875 }, { x: recovery.x!, z: recovery.z!, r: 24 });
});
