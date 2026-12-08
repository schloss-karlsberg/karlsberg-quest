import { expect, it } from 'vitest';
import { evaluate, type StoryEnv, whereOf } from '../src/systems/story/engine';
import type { StoryFile } from '../src/systems/story/types';
import { lineFree } from '../src/world/route';
import quests from '../content/quests/02-kapitel-2.quests.json';
import story from '../content/story/02-kapitel-2.story.json';
import { authoredMarker, clues, expectWalk, grounds, questMarker } from './campaign-wayfinding-fixture';
import { checkQuestLegs } from './campaign-wayfinding-quest-legs';

// Preserve the full February route chain, including the complete indoor approaches.
checkQuestLegs(quests, story, 240_000);

// Keep the full return leg from the dam to the missed memory.
it('walks back from the dam to Landremont’s missed memory', { timeout: 40_000 }, () => {
  const w = grounds('1793-02', false);
  const beat = (story as StoryFile).beats.find((b) => b.id === 'k2_11')!;
  const recovery = beat.on!.find((r) => r.id === 'k2_11-erinnerung')!.do[0]!;
  expect(recovery.do).toBe('objective');
  if (recovery.do !== 'objective') throw new Error('Missing recovery objective');
  expectWalk(w, { x: 819, z: -875 }, { x: recovery.x!, z: recovery.z!, r: 24 });
});

// Keep the live arrival walk after checking marker parity.
it('points the Wachbuch handoff at the same Ehrenhof arrival as the quest', { timeout: 15_000 }, () => {
  const beat = (story as StoryFile).beats.find((beat) => beat.id === 'k2_5')!;
  const target = questMarker(quests, 'q.k2.warnung', 'hof');
  const directions = [authoredMarker(beat, 'k2.durchfahrt'), beat.on!.find((reaction) => reaction.id === 'k2_5-nacht')!.do[0]!];
  for (const direction of directions) {
    expect(direction).toMatchObject({ x: target.x, z: target.z });
  }
  expect(whereOf(beat.on!.find((reaction) => reaction.id === 'k2_5-hof')!.when)).toEqual({ x: target.x, z: target.z, r: target.r });
  expect(Math.hypot(target.x - 1224, target.z + 1138)).toBeGreaterThan(target.r);
  const w = grounds('1793-02', false);
  expectWalk(w, { x: 1181.5, z: -1121.5 }, target);
});

it('starts the Orangerie memory within sight and range of its marker', () => {
  const w = grounds('1793-02', false);
  const target = clues.get('clue.k2.orangerie')!.where;
  const beat = (story as StoryFile).beats.find((beat) => beat.id === 'k2_3')!;
  const gate = beat.on!.find((reaction) => reaction.id === 'k2_3-echo')!.when;
  const conditions = (x: number, z: number, sightTo: StoryEnv['sightTo']): StoryEnv => ({
    x, z, sightTo, era: '1793-02', flags: {}, inventory: { clues: [], nouns: [], items: [] },
    chronik: {}, scan: 0, map: false, stance: 'stand', lantern: false, caseFacts: () => null,
  });
  const testGate = (env: StoryEnv) => evaluate(gate, env, {}, 'orangerie', 0);
  expect(testGate(conditions(1285, -933, () => false))).toBe(false);
  expect(testGate(conditions(target.x + 2, target.z, () => false))).toBe(false);
  expect(testGate(conditions(target.x + 2, target.z, () => true))).toBe(true);
  expectWalk(w, { x: 1300, z: -956 }, { x: target.x, z: target.z, r: target.radius }, ({ x, y, z }) => {
    return testGate(conditions(x, z, (tx, tz) => lineFree(x, z, tx, tz, (px, pz) => w.collider.hits(px, pz, 0.08, y), 0.2)));
  });
});

it('continues down the shipped frost trail when approaching short of the report’s bend', () => {
  const w = grounds('1793-02', false);
  const target = authoredMarker((story as StoryFile).beats.find((beat) => beat.id === 'k2_2')!, 'k2.allee');
  const route = expectWalk(w, { x: 1628.5, z: -408 }, target);
  expect(route.seconds).toBeLessThan(80);
});
