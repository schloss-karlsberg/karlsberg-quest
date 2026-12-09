import { expect, it } from 'vitest';
import tour from '../content/story/00-tour.story.json';
import k1 from '../content/story/01-kapitel-1.story.json';
import k2 from '../content/story/02-kapitel-2.story.json';
import k3 from '../content/story/03-kapitel-3.story.json';
import k4 from '../content/story/04-kapitel-4.story.json';
import k1Quests from '../content/quests/01-kapitel-1.quests.json';
import k2Quests from '../content/quests/02-kapitel-2.quests.json';
import k4Quests from '../content/quests/04-kapitel-4.quests.json';
import { loadBundledContent } from '../src/content/db';
import { DEFAULT_BINDINGS } from '../src/player/input';
import type { QuestFile } from '../src/rpg/types';
import { clueStatus, type ClueEnv, requiredScan } from '../src/systems/chronik/logic';
import type { Action, Beat, Condition, StoryFile } from '../src/systems/story/types';
import { objectiveInputText } from '../src/ui/actionLabel';

const chapters = [tour, k1, k2, k3, k4] as StoryFile[];
const beats = new Map(chapters.flatMap((chapter) => chapter.beats.map((beat) => [beat.id, beat] as const)));

function actions(beat: Beat): Action[] {
  return [...beat.enter ?? [], ...beat.on?.flatMap((r) => r.do) ?? [], ...beat.exit ?? []];
}

function hasPlayerGate(condition: Condition): boolean {
  if ('all' in condition) return condition.all.some(hasPlayerGate);
  if ('any' in condition) return condition.any.some(hasPlayerGate);
  if ('not' in condition) return hasPlayerGate(condition.not);
  return 'stance' in condition || 'lantern' in condition || 'room' in condition ||
    'scan' in condition || 'map' in condition || ('speed' in condition && condition.speed.lte !== undefined);
}

// Nearby clue prompts, which use the actual clue data and discoverability, are exercised by
// chronik-session.test.ts. The rest of the conditions are owned by the story and encounter systems.
const hints = [
  ['t1', 'come close enough to hear the start of the tour', /Kommt mal näher/],
  ['t2', 'talk to and listen to the guide', /Gerold Imhoff zuhören/],
  ['t2', 'look up to where the palace stood', /Schauen · zum Berg hinauf/],
  ['t3', 'wait for the guide and follow the group', /Der Gruppe folgen/],
  ['t6', 'listen at the Felsenpfad', /Das hier ist der Felsenpfad/],
  ['t10', 'crouch and hold still', /geduckt.*stillhalten/i],
  ['t10', 'phone down for the guide while he briefs the player', /Pssst\. Da unten\. Nicht bewegen/],
  ['t13', 'listen at the pond', /Der Karlsbergweiher hier ist/],
  ['t15', 'listen and wait for the group to leave the spring', /Ruh dich hier kurz aus/],
  ['t16', 'approach the front of the trough after the glint', /Vorn an den Trog treten/],
  ['t17', 'listen before touching the water', /Laub zuhören/],
  ['t2b', 'take the group photo with the phone', /Fotomodus öffnen und die Gruppe ins Bild nehmen/],
  ['t18', 'listen to Laub on arriving in 1789', /Laub zuhören/],
  ['t19', 'strike the mist with the staff, then dodge', /Zuschlagen: den Nebelling treffen/],
  ['t19', 'dodge when it crouches', /Ausweichen, wenn er sich duckt/],
  ['t20', 'walk to the Bleiche once the tour is complete', /Zur Bleiche gehen/],
  ['k1_0', 'keep the Bleiche bearing during the chapter brief', /Zur Bleiche gehen/],
  ['k1_0b', 'stand outside Liese’s sight or ask', /Weg von der Bleiche.*schleichen oder fragen/],
  ['k1_0c', 'listen at the writing table before walking to the gate', /Am Schreibtisch: Laub zuhören/],
  ['k1_0c', 'stand still during inspection', /Laterne aus.*stillstehen/],
  ['k1_1', 'enter the gate and listen to the guard after inspection', /Hinter dem Gitter der Wache zuhören/],
  ['k1_2', 'reach the Registratur through the Nordflügel', /Zur Registratur: Westtür in der Durchfahrt im Nordflügel/],
  ['k1_12', 'extinguish the lantern', /Laterne löschen/],
  ['k1_13', 'light the lantern', /Laterne anzünden/],
  ['k1_14b', 'stay within the pack’s boundary', /Bleiben Sie im Kreis/],
  ['k2_1', 'light the lantern at the Parkzaun', /Laterne anzünden/],
  ['k2_2', 'dark and crouched for the stealth approach', /Laterne aus.*Ducken/],
  ['k2_3', 'hear the memory that starts on arrival', /Mannlichs Fenster an der Orangerie lauschen$/],
  ['k2_5', 'reach the Kabinett in February 1793', /Q drücken, um in die Nacht zurückzukehren/],
  ['k2_5', 'reach the inner door and listen', /Tür zum Schreibkabinett.*lauschen/],
  ['k2_6', 'listen again at the same Kabinett door', /derselben Kabinetttür weiterlauschen/],
  ['k2_9', 'speak to Jost at the gate', /Mit Jost am Ehrenhofgitter sprechen/],
  ['k2_8', 'wait until the wagons pass', /Warte, bis sie vorüberziehen/],
  ['k2_10', 'return to the Ehrenhof for the escape route', /Am Ehrenhof Q drücken/],
  ['k3_1', 'go to the Nordflügel and speak to Soll', /Registratur im Nordflügel/],
  ['k3_3', 'reach the upstairs Festsaal and crouch in the smoke', /geduckt über die Prunktreppe zum Festsaal/],
  ['k3_4', 'enter the upper Festsaal in July 1793', /Prunktreppe zum Festsaal/],
  ['k4_8', 'return to 1796 to hear the well echo', /zurück nach 1796/],
  ['k4_13b', 'blow the horn Jost hands over', /Horn blasen: drei lange Töne/],
] as const;

it.each(hints)('%s tells the player how to %s', (id, _condition, hint) => {
  const texts = actions(beats.get(id)!).flatMap((action) =>
    'text' in action && typeof action.text === 'string' ? [action.text] : []);
  expect(texts.some((text) => hint.test(text))).toBe(true);
});

it('covers authored listening waits, phone-down lines and player-controlled gates', () => {
  // The Chapter 1 bridge, the February closing waits and the July table / cold smoke
  // (k3_10, k3_11) drain automatically without a new player interaction.
  const known = new Set<string>([...hints.map(([id]) => id), 'k1_17', 'k2_12', 'k2_13', 'k3_10', 'k3_11', 'k4_12']);
  for (const beat of beats.values()) {
    const conditions = [beat.complete, ...beat.on?.map((r) => r.when) ?? [], ...(beat.timerWhile ? [beat.timerWhile] : [])];
    const wait = actions(beat).some((action) => action.do === 'say' && (action.wait || action.phoneDown));
    const gatedChoice = actions(beat).some((action) =>
      action.do === 'choice' && action.options.some((option) => option.when && hasPlayerGate(option.when)));
    if (wait || gatedChoice || conditions.some(hasPlayerGate)) {
      expect(known.has(beat.id), `${beat.id} needs a condition and an in-game hint in the table`).toBe(true);
    }
  }

  const finale = k4Quests.quests.find((quest) => quest.id === 'q.k4.stellen')!;
  expect(finale.objectives.find((objective) => objective.id === 'hinlegen')?.text_de).toMatch(/Hinlegen \(\{prone\}\).*Laterne anzünden \(\{lantern\}\).*liegen bleiben/);
});

const gatedClues = [...loadBundledContent().clues.values()].filter((clue) =>
  /^(tour|k[1-4])$/.test(clue.chapter ?? '') && (clue.requires || clue.needsLantern || requiredScan(clue)));

it.each(gatedClues)('$id cannot be found early and opens once its prerequisites are met', (clue) => {
  const { clues = [], flags = [], skill } = clue.requires ?? {};
  const [skillId, tier = '1'] = skill?.split(':') ?? [];
  const lantern = clue.requires?.lantern ?? clue.needsLantern;
  const ready: ClueEnv = {
    found: clues, flags: Object.fromEntries(flags.map((flag) => [flag, true])),
    skills: skillId ? { [skillId]: Number(tier) } : {}, scanMode: requiredScan(clue), lanternLit: lantern ?? false,
  };
  expect(clueStatus(clue, ready)).toBe('available');
  for (const id of clues) expect(clueStatus(clue, { ...ready, found: clues.filter((found) => found !== id) })).toBe('hidden');
  for (const flag of flags) expect(clueStatus(clue, { ...ready, flags: { ...ready.flags, [flag]: false } })).toBe('hidden');
  if (skillId) expect(clueStatus(clue, { ...ready, skills: { [skillId]: Number(tier) - 1 } })).toBe('hidden');
  if (ready.scanMode) expect(clueStatus(clue, { ...ready, scanMode: ready.scanMode - 1 })).toBe('needs-scan');
  if (lantern !== undefined) expect(clueStatus(clue, { ...ready, lanternLit: !lantern })).toBe(lantern ? 'needs-lantern' : 'needs-dark');
});

it.each([
  [false, /\(L\).*\(E halten\)/],
  [true, /Laterne ausschalten.*Aktion halten/],
] as const)('resolves the Rondell tracker controls for touch=%s', (touchMode, controls) => {
  const objective = actions(beats.get('k1_12')!).find((action) => action.do === 'objective' && action.id === 'k1.feuerwerk');
  expect(objective?.do === 'objective' && objectiveInputText(objective.text!, 'Q', { touchMode })).toMatch(controls);
});

it('does not ask the player to toggle an already extinguished lantern at the Rondell', () => {
  const objective = actions(beats.get('k1_12')!).find((action) => action.do === 'objective' && action.id === 'k1.feuerwerk');
  expect(objective?.do === 'objective' && objectiveInputText(objective.text!, 'Epoche', { touchMode: true }, { lanternLit: false }))
    .toBe('Am Rondell lauschen · Aktion halten');
});

it('teaches dodging during the Karlslust chase with the active binding or touch label', () => {
  const chase = actions(beats.get('k1_14')!).find((action) => action.do === 'objective' && action.id === 'k1.flucht');
  if (chase?.do !== 'objective') throw new Error('Missing chase objective');
  const bindings = { ...DEFAULT_BINDINGS, dodge: ['KeyJ'] };
  expect(objectiveInputText(chase.text!, 'Q', { touchMode: false, bindings })).toContain('Weich Hundesprüngen aus (J)');
  expect(objectiveInputText(chase.text!, 'Epoche', { touchMode: true, bindings })).toContain('Bei Sprüngen Ausweichen antippen');
  expect(actions(beats.get('k1_14')!).filter((action) => action.do === 'toast' && /Leertaste|Umschalt/.test(action.text))).toEqual([]);
});

it('uses the touch or rebound listen control in objectives from older saves', () => {
  const text = 'In Mannlichs Fenstern brennt Licht (E halten: lauschen)';
  expect(objectiveInputText(text, 'Epoche', { touchMode: true })).toContain('(Aktion halten: lauschen)');
  expect(objectiveInputText(text, 'Q', { touchMode: false, bindings: { ...DEFAULT_BINDINGS, listen: ['KeyJ'] } })).toContain('(J halten: lauschen)');
});

it.each([
  [false, /Laterne aus \(P\).*Ducken \(K\)/],
  [true, /Laterne ausschalten.*Ducken antippen/],
] as const)('names the frost patrol controls and safe route for touch=%s', (touchMode, controls) => {
  const objective = actions(beats.get('k2_2')!).find((action) => action.do === 'objective' && action.id === 'k2.reagieren');
  const route = actions(beats.get('k2_2')!).find((action) => action.do === 'objective' && action.id === 'k2.leise');
  expect(route?.do === 'objective' && route.text).toBe('Geduckt am Rand zur Hecke');
  const input = { touchMode, bindings: { ...DEFAULT_BINDINGS, lantern: ['KeyP'], crouch: ['KeyK'] } };
  expect(objective?.do === 'objective' && objectiveInputText(objective.text!, 'Q', input)).toMatch(controls);
});

it.each([
  ['q.k1.karlslust', 'rondell', /Laterne ausschalten.*Aktion gedrückt halten/, k1Quests],
  ['q.k1.karlslust', 'seite', /Laterne einschalten.*untersuchen mit Aktion/, k1Quests],
  ['q.k2.spur', 'fetzen', /Laterne einschalten.*Wollfetzen untersuchen mit Aktion/, k2Quests],
] as const)('%s/%s has a touch hint when progress stalls', (questId, objectiveId, hint, file) => {
  const objective = (file as QuestFile).quests.find((quest) => quest.id === questId)?.objectives.find((step) => step.id === objectiveId);
  expect(objectiveInputText(objective?.hint_de ?? '', 'Epoche', { touchMode: true })).toMatch(hint);
});
