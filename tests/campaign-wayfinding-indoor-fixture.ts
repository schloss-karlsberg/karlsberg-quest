import { describe, expect, it } from 'vitest';
import k1 from '../content/quests/01-kapitel-1.quests.json';
import k2 from '../content/quests/02-kapitel-2.quests.json';
import k3 from '../content/quests/03-kapitel-3.quests.json';
import k4 from '../content/quests/04-kapitel-4.quests.json';
import { ERA_INFO, type Era } from '../src/core/era';
import type { Action, StoryFile } from '../src/systems/story/types';
import type { QuestDef } from '../src/rpg/types';
import { checkInteriorStarts, follow, grounds, roomForGoal, spring, type Spot } from './campaign-wayfinding-fixture';

export function checkIndoorStoryMarkers(stories: readonly (readonly [{ chapter: string }, Era])[], timeout = 90_000): void {
  describe('authored indoor story markers on the shipped collision data', () => {
    function markers(actions: readonly Action[] = []): Extract<Action, { do: 'objective' }>[] {
      return actions.flatMap((a) => a.do === 'objective' && a.x !== undefined && a.z !== undefined ? [a] :
        a.do === 'choice' ? a.options.flatMap((option) => markers(option.then)) : []);
    }
    const roomObjectives = [k1, k2, k3, k4].flatMap((file) => (file.quests as QuestDef[]).flatMap((q) =>
      q.objectives.filter((o) => o.type === 'room' && o.where)));
    it.each(stories.map(([story, era]) => ({ chapter: story.chapter, story, era })))('checks room directions in $chapter', ({ story: data, era }) => {
      if (ERA_INFO[era].palace === 'hidden') return;
      const story = data as StoryFile;
      const w = grounds(era, era === '1789');
      const verified = new Set<string>();
      const failures: string[] = [];
      let previous: Spot = story.checkpoint ?? spring;
      function check(actions: readonly Action[], from: Spot): Spot {
        let last = from;
        for (const a of markers(actions)) {
          const x = a.x!, z = a.z!;
          const questRoom = roomObjectives.find(({ where }) => where?.x === x && where.z === z);
          const goal = { x, z, room: questRoom?.room ?? questRoom?.where?.room, r: 6 };
          if (roomForGoal(w, goal)) {
            const result = follow(w, last, goal);
            if (!result.reached || !result.valid) failures.push(`${a.id}, preceding marker: ${result.trace}`);
            const key = `${x}/${z}/${goal.room}`;
            if (!verified.has(key)) {
              verified.add(key);
              failures.push(...checkInteriorStarts(w, goal, result.buildings).map((failure) => `${a.id}, ${failure}`));
            }
            last = result.reached ? result.end : goal;
          } else last = goal;
        }
        return last;
      }
      for (const r of story.on ?? []) check(r.do, previous);
      for (const beat of story.beats) {
        previous = check(beat.enter ?? [], previous);
        for (const r of beat.on ?? []) check(r.do, previous);
        previous = check(beat.exit ?? [], previous);
      }
      expect(failures).toEqual([]);
    }, timeout);
  });
}
