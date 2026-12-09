import { expect, it } from 'vitest';
import { QUEST_TALK_R } from '../src/systems/npc';
import type { Action, Condition, NpcAction, StoryFile } from '../src/systems/story/types';

function circles(condition: Condition | undefined) {
  function collect(c: Condition): Extract<Condition, { enter: unknown }>['enter'][] {
    if ('enter' in c) return [c.enter];
    if ('all' in c) return c.all.flatMap(collect);
    if ('any' in c) return c.any.flatMap(collect);
    return [];
  }
  return condition ? collect(condition) : [];
}

it('keeps proximity steps within reach of their NPC talk prompts across the campaign', () => {
  const files = Object.values(import.meta.glob<StoryFile>('../content/story/0[0-5]-*.story.json', {
    eager: true, import: 'default',
  }));
  const checked = new Set<string>();
  for (const story of files) {
    const reactions = [...story.on ?? [], ...story.beats.flatMap((beat) => beat.on ?? [])];
    const actions: Action[] = [...reactions.flatMap((reaction) => reaction.do),
      ...story.beats.flatMap((beat) => [...beat.enter ?? [], ...beat.exit ?? []])];
    const people = actions.filter((a): a is NpcAction & { x: number; z: number } =>
      a.do === 'npc' && a.op === 'spawn' && a.x !== undefined && a.z !== undefined);
    const conditions = [
      ...reactions.map((reaction) => ({ id: reaction.id, when: reaction.when })),
      ...story.beats.map((beat) => ({ id: beat.id, when: beat.complete })),
    ];
    for (const { id, when } of conditions) for (const circle of circles(when)) for (const person of people) {
      if (circle.era && person.era && circle.era !== person.era) continue;
      // A person placed in a palace room talks only inside that room, on its storey; an enter circle
      // on the map is not there (round 22: Hanne at the Festsaal's far wall stands 3.4 m across from
      // the vestibule spot of k3_5's escape retry, one storey above it, and leaves with k3_4).
      if ((person as { room?: string }).room) continue;
      const offset = Math.hypot(person.x - circle.x, person.z - circle.z);
      // A watch or scenery trigger offset from the person is a separate place.
      if (offset >= QUEST_TALK_R) continue;
      expect(circle.r, `${story.chapter}/${id}: ${person.npc}`).toBeGreaterThanOrEqual(QUEST_TALK_R + offset);
      checked.add(person.npc);
    }
  }
  // `soll`: the Balsam at his table in the Baumagazin yard (k4, 14 m round him). The party's
  // welcome (beat e3) no longer waits for the player to walk into a circle round the group (it
  // had Herr Soll's double inside it): the player arrives next to the host.
  expect(checked).toEqual(new Set(['imhoff', 'liese', 'gardist-tor', 'gaertner', 'hanne', 'soll']));
});
