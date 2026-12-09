import { expect, it } from 'vitest';
import quests from '../content/quests/03-kapitel-3.quests.json';
import story from '../content/story/03-kapitel-3.story.json';
import { GARDEN_VIA, gardenApproach } from '../src/systems/court/zones';
import { festsaalSpots } from '../src/systems/interiors/festsaal';
import { createFireSchedule } from '../src/systems/fx/fire/schedule';
import { FireSim } from '../src/systems/fx/fire/sim';
import { createStorySlice, evaluate, type StoryEnv } from '../src/systems/story/engine';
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

it('links the south service stair to a safe upstairs approach and the south wing', () => {
  const w = grounds('1793-07', false);
  const plan = w.walkingPlan!;
  const stair = plan.rooms.find((room) => room.roomId === 'B01.1.eg-dienertreppe-sued')!;
  const links = (index: number) => plan.doors.filter((door) => door.a === index || door.b === index)
    .map((door) => plan.rooms[door.a === index ? door.b : door.a]?.roomId ?? 'outside');
  expect(links(stair.index)).toContain('B01.2.og-garderobe-sued');
  expect(links(stair.index)).toContain('B02.1.eg-durchgang-cdl');
});

// The fire keeps burning during the walk. At 110 s the south stair (collapse at 128.4 s) comes
// down while a crouched player from the Festsaal is on it: it closes behind them, not in their way.
it.each([45, 110])('walks the shipped escape from each Festsaal prop, the stair door, the Kabinett, the retry landing and the gallery under the fire from %i s', { timeout: 90_000 }, (clock) => {
  const first = grounds('1793-07', false);
  const plan = first.walkingPlan!;
  const hall = plan.rooms.find((room) => room.roomId === 'B01.2.og-festsaal')!;
  const goal = { x: 1233, z: -1103, room: null };
  const cabinet = first.roomAnchor!('B01.2.og-kabinett')!;
  const gallery = first.roomAnchor!('B06.1.bildergalerie')!;
  const starts = [...festsaalSpots(hall, plan.doors, plan.windows).map((spot) => ({ ...spot, y: hall.floor, room: hall.roomId })),
    { ...cabinet, room: 'B01.2.og-kabinett', key: 'kabinett' },
    // flucht-wiederholen in 03-kapitel-3.story.json
    { x: 1258.8, z: -1106.55, y: 346.2, room: 'B01.1.eg-dienertreppe-sued', key: 'retry' },
    { ...gallery, room: 'B06.1.bildergalerie', key: 'gallery' }];
  const southWing = ['B01.1.eg-dienertreppe-sued', 'B02.1.eg-durchgang-cdl', 'B02.1.eg-garderobe',
    'B02.1.eg-korridor', 'B02.1.eg-durchfahrt'];
  const hallRoute = [hall.roomId, 'B01.2.og-audienzzimmer', 'B01.2.og-paradeschlafzimmer',
    'B01.2.og-garderobe-sued', ...southWing];
  const galleryRoute = ['B06.1.bildergalerie', 'B06.1.vorraum-west', 'B04.1.eg-treppe-nord',
    'B04.2.og-bibliothek', 'B04.2.og-naturalienkabinett', 'B04.2.og-physik', 'B04.2.og-kupferstich',
    'B04.1.eg-treppe-sued', 'B03.1.eg-registratur', 'B03.1.eg-korridor-west', 'B03.1.eg-durchfahrt'];
  // The k3_5 objective a player reads in each room: it names the way the lead takes.
  const escape = (story as unknown as StoryFile).beats.find((beat) => beat.id === 'k3_5')!;
  const objective = (flags: Record<string, unknown>) => {
    const env = { era: '1793-07', flags, inventory: { clues: [], nouns: [], items: [] } } as unknown as StoryEnv;
    const texts = (escape.on ?? []).filter((rule) => evaluate(rule.when, env, {}, rule.id, 0))
      .flatMap((rule) => rule.do).flatMap((action) => action.do === 'objective' && action.id === 'k3.hinaus' ? [action.text] : []);
    expect(texts, JSON.stringify(flags)).toHaveLength(1);
    return texts[0];
  };
  let collapsedOnStair = 0;
  for (const start of starts) {
    // A fresh world for each walk: a collapse blocks its room for the rest of the fire.
    const w = start === starts[0] ? first : grounds('1793-07', false);
    const ctx = w.interiorContext;
    ctx.state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: 'k3', beat: 'k3_5' };
    const fire = new FireSim(createFireSchedule(ctx.data.rooms, ctx.data.footprints.buildings), 300);
    for (const change of fire.advance(clock)) ctx.events.emit('fire:room', { roomId: change.unit.id, state: change.state });
    const rooms: string[] = [];
    const read = new Set<string | null | undefined>();
    const result = follow(w, start, goal, undefined, () => {
      if (ctx.state.state.flags['interior.room']) read.add(objective(ctx.state.state.flags));
      for (const change of fire.advance(1 / 60)) {
        ctx.events.emit('fire:room', { roomId: change.unit.id, state: change.state });
        if (change.state === 'collapsed' && ctx.state.state.flags['interior.room'] === 'B01.1.eg-dienertreppe-sued') collapsedOnStair++;
      }
      const room = ctx.state.state.flags['interior.room'];
      if (typeof room === 'string' && room && room !== rooms.at(-1)) rooms.push(room);
    }, undefined, { crouch: true });
    expect(result.reached, result.trace).toBe(true);
    // The gallery is in another component and reaches the Ehrenhof through the Nordflügel.
    const expected = start.key === 'gallery' ? galleryRoute :
      start.key === 'kabinett' ? [start.room, ...southWing] : start.key === 'retry' ? southWing : hallRoute;
    expect(rooms, start.key).toEqual(expected);
    expect([...read], start.key).toEqual([start.key === 'gallery' ? 'Geduckt zur nördlichen Durchfahrt' : 'Südliche Dienertreppe, dann Durchfahrt']);
  }
  if (clock === 110) expect(collapsedOnStair).toBeGreaterThan(0);
});
