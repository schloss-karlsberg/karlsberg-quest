import { expect, it } from 'vitest';
import tour from '../content/story/00-tour.story.json';
import k1 from '../content/story/01-kapitel-1.story.json';
import k2 from '../content/story/02-kapitel-2.story.json';
import k3 from '../content/story/03-kapitel-3.story.json';
import k4 from '../content/story/04-kapitel-4.story.json';
import k4Quests from '../content/quests/04-kapitel-4.quests.json';
import type { Action, Beat, Condition, StoryFile } from '../src/systems/story/types';
import { objectiveInputText } from '../src/ui/actionLabel';

const chapters = [tour, k1, k2, k3, k4] as StoryFile[];
const beats = new Map(chapters.flatMap((chapter) => chapter.beats.map((beat) => [beat.id, beat] as const)));

function actions(beat: Beat): Action[] {
  return [...beat.enter ?? [], ...beat.on?.flatMap((r) => r.do) ?? []];
}

function hasPlayerGate(condition: Condition): boolean {
  if ('all' in condition) return condition.all.some(hasPlayerGate);
  if ('any' in condition) return condition.any.some(hasPlayerGate);
  if ('not' in condition) return hasPlayerGate(condition.not);
  return 'stance' in condition || 'lantern' in condition;
}

// Nearby clue prompts, which use the actual clue data and discoverability, are exercised by
// chronik-session.test.ts. The rest of the conditions are owned by the story and encounter systems.
const hints = [
  ['t10', 'crouch and hold still', /geduckt.*stillhalten/i],
  ['t10', 'phone down for the guide', /geduckt.*stillhalten/i],
  ['t17', 'listen before touching the water', /Laub zuhören/],
  ['k1_0b', 'stand outside Liese’s sight or ask', /geduckt oder außen herum/],
  ['k1_0c', 'stand still during inspection', /Laterne aus.*stillstehen/],
  ['k1_12', 'extinguish the lantern', /Laterne löschen/],
  ['k1_13', 'light the lantern', /Laterne anzünden/],
  ['k2_1', 'light the lantern at the Parkzaun', /Laterne anzünden/],
  ['k2_2', 'dark and crouched for the stealth approach', /Laterne aus.*Geduckt/],
  ['k2_5', 'reach the Kabinett in February 1793', /Zurück in die Nacht.*Q/],
  ['k2_8', 'choose a lantern state on departure', /Laterne an oder aus/],
  ['k3_4', 'enter the upper Festsaal in July 1793', /Festsaal/],
  ['k4_8', 'return to 1796 to hear the well echo', /zurück nach 1796/],
] as const;

it.each(hints)('%s tells the player how to %s', (id, _condition, hint) => {
  const texts = actions(beats.get(id)!).flatMap((action) =>
    'text' in action && typeof action.text === 'string' ? [action.text] : []);
  expect(texts.some((text) => hint.test(text))).toBe(true);
});

it('covers each authored stance, lantern and required phone-down condition', () => {
  const known = new Set<string>([...hints.map(([id]) => id), 'k4_12']);
  for (const beat of beats.values()) {
    const conditions = [beat.complete, ...beat.on?.map((r) => r.when) ?? []];
    const phoneDown = actions(beat).some((action) => action.do === 'say' && action.phoneDown);
    const gatedChoice = actions(beat).some((action) =>
      action.do === 'choice' && action.options.some((option) => option.when && hasPlayerGate(option.when)));
    if (phoneDown || gatedChoice || conditions.some(hasPlayerGate)) {
      expect(known.has(beat.id), `${beat.id} needs a condition and an in-game hint in the table`).toBe(true);
    }
  }

  const finale = k4Quests.quests.find((quest) => quest.id === 'q.k4.stellen')!;
  expect(finale.objectives.find((objective) => objective.id === 'hinlegen')?.text_de).toMatch(/Hinlegen.*Laterne an/);
});

it.each([
  [false, /\(L\).*\(E halten\)/],
  [true, /\(Laterne\).*\(Aktion halten\)/],
] as const)('resolves the Rondell tracker controls for touch=%s', (touchMode, controls) => {
  const objective = actions(beats.get('k1_12')!).find((action) => action.do === 'objective' && action.id === 'k1.feuerwerk');
  expect(objective?.do === 'objective' && objectiveInputText(objective.text!, 'Q', { touchMode })).toMatch(controls);
});
