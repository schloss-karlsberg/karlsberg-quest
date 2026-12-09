import { expect, it } from 'vitest';
import quests from '../content/quests/03-kapitel-3.quests.json';
import story from '../content/story/03-kapitel-3.story.json';
import { GARDEN_VIA, gardenApproach } from '../src/systems/court/zones';
import { QuestRoute, questNavigation } from '../src/systems/quests/routeLead';
import type { StoryFile } from '../src/systems/story/types';
import { follow, grounds } from './campaign-wayfinding-fixture';
import { checkQuestLegs } from './campaign-wayfinding-quest-legs';

// Preserve the full July route chain and its alternate starts through the intact palace.
checkQuestLegs(quests, story, 400_000);

it('turns the July garden lead north through the Durchfahrt and round the east side', () => {
  expect(gardenApproach(1233, -1103)).toEqual(GARDEN_VIA[0]);
  expect(gardenApproach(1215, -1120)).toEqual(GARDEN_VIA[0]);
  expect(gardenApproach(1234, -1092)).toEqual(GARDEN_VIA[0]);
  expect(gardenApproach(1233, -1076)).toEqual(GARDEN_VIA[1]);
  expect(gardenApproach(1260, -1068)).toEqual(GARDEN_VIA[1]);
  // East of KB-B01 the straight leg to the garden is clear; elsewhere the ground route leads.
  expect(gardenApproach(1282, -1074)).toBeNull();
  expect(gardenApproach(1290, -1130)).toBeNull();
  expect(gardenApproach(1215, -1187)).toBeNull();
  expect(gardenApproach(1150, -1112)).toBeNull();
});

it('leads from the July escape round the palace into the garden without entering KB-B01', { timeout: 30_000 }, () => {
  const beat = (story as StoryFile).beats.find((b) => b.id === 'k3_5')!;
  const garden = beat.exit!.find((a) => a.do === 'objective' && a.id === 'k3.garten');
  if (garden?.do !== 'objective' || garden.x === undefined || garden.z === undefined) throw new Error('Missing k3.garten');
  const exit = { x: 1233, z: -1103 };
  // The story lead carries no room for k3.garten (only k3.hinaus is pinned outdoors), so the
  // plain ground route may take the burning vestibule as the short cut from the courtyard.
  const goal = { x: garden.x, z: garden.z, r: 20, room: undefined };
  const w = grounds('1793-07', false);
  const route = new QuestRoute();
  const rooms = new Set<string>();
  // The same composition as QuestSystem.navigate(): the via point replaces the target until it is null.
  const lead = (now: number) => {
    const p = w.interiorContext.player.position;
    const via = gardenApproach(p.x, p.z);
    return questNavigation(route, w, p, via ? { ...goal, ...via } : goal, '1793-07', now);
  };
  let tick = 0;
  const result = follow(w, exit, goal, undefined, (player) => {
    tick++;
    const space = w.spaceAt?.(player.position.x, player.position.z, player.position.y) ?? -1;
    const room = space >= 0 ? w.walkingPlan?.rooms[space] : undefined;
    if (room) rooms.add(room.roomId);
  }, undefined, { sprint: true, lead: () => lead(tick / 60) });
  expect(result.reached && result.valid, result.trace).toBe(true);
  expect([...rooms].filter((id) => id.startsWith('B01.'))).toEqual([]);
  expect(rooms.has('B01.1.eg-vestibuel')).toBe(false);
  // About 170 m round the palace: well within the half-minute sprint the escape promises.
  expect(result.seconds).toBeLessThan(35);
  console.log(`k3.garten walk: ${result.seconds.toFixed(2)} s sprinting, rooms ${[...rooms].join(',') || 'none'}`);
});
