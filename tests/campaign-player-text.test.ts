import { expect, it } from 'vitest';
import { loadBundledContent } from '../src/content/db';
import { loadBundledQuests } from '../src/systems/quests/data';
import { substituteName } from '../src/systems/story/dialogue/presenter';
import { loadBundledStories } from '../src/systems/story/stories';
import type { Action } from '../src/systems/story/types';
import { objectiveInputText } from '../src/ui/actionLabel';

const unresolved = /\{[^{}]+\}/;

it('resolves every authored quest and story objective in keyboard and touch guidance', () => {
  const objective = (text: string) => {
    for (const touchMode of [false, true]) {
      for (const lanternLit of [false, true]) {
        expect(objectiveInputText(text, touchMode ? 'Epoche' : 'Q', { touchMode }, { lanternLit }), text).not.toMatch(unresolved);
      }
    }
  };
  for (const { story } of loadBundledStories()) {
    const actions: Action[] = [
      ...(story.leave ?? []), ...(story.on ?? []).flatMap((reaction) => reaction.do),
      ...story.beats.flatMap((beat) => [
        ...(beat.enter ?? []), ...(beat.exit ?? []), ...(beat.on ?? []).flatMap((reaction) => reaction.do),
      ]),
    ];
    for (const action of actions) {
      if (action.do === 'objective' && action.text) objective(action.text);
      if (action.do === 'say') {
        for (const line of [action.text, ...(action.variants ?? []), ...Object.values(action.text_by_era ?? {})]) {
          if (line) expect(substituteName(line, 'Kim'), action.id).not.toMatch(unresolved);
        }
      }
    }
  }
  for (const { data } of loadBundledQuests()) {
    for (const quest of data.quests) {
      for (const step of quest.objectives) objective(step.text_de);
      for (const line of [...(quest.history ?? []), ...(quest.offer ?? []), ...(quest.turnin_lines ?? [])]) {
        expect(line.text, quest.id).not.toMatch(unresolved);
      }
      for (const text of [quest.title_de, quest.summary_de]) expect(text, quest.id).not.toMatch(unresolved);
    }
  }
});

it('keeps all generated NPC, echo and radio dialogue free of unresolved player text', () => {
  for (const line of loadBundledContent().dialogue.values()) {
    const direct = line.trigger.event === 'npc:talk' || line.trigger.event === 'echo:start';
    expect(direct ? line.text_de : substituteName(line.text_de, 'Kim'), line.id).not.toMatch(unresolved);
  }
});

it('names the Westblick examine action and keeps Jost’s fictional reply without a source label', () => {
  const content = loadBundledContent();
  const west = loadBundledQuests().flatMap(({ data }) => data.quests)
    .find((quest) => quest.id === 'q.k4.karren')!.objectives.find((step) => step.id === 'hohenburg')!;
  expect(west.type).toBe('examine');
  expect(objectiveInputText(west.text_de, 'Q')).toContain('untersuchen (E)');
  expect(content.dialogue.get('jost.k2.03')?.sources).toBeUndefined();
});
