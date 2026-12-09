import { expect, it } from 'vitest';
import tourStory from '../content/story/00-tour.story.json';
import k4Story from '../content/story/04-kapitel-4.story.json';
import k3 from '../content/quests/03-kapitel-3.quests.json';
import k4 from '../content/quests/04-kapitel-4.quests.json';
import k1 from '../content/quests/01-kapitel-1.quests.json';
import k2 from '../content/quests/02-kapitel-2.quests.json';
import k1Story from '../content/story/01-kapitel-1.story.json';
import k3Story from '../content/story/03-kapitel-3.story.json';
import k2Story from '../content/story/02-kapitel-2.story.json';
import { PICKUP_REACH } from '../src/systems/progression';
import type { Era } from '../src/core/era';
import { PLAYER_RADIUS } from '../src/player/player';
import { roomForGoal } from './campaign-wayfinding-fixture';
import type { Beat } from '../src/systems/story/types';
import type { QuestFile } from '../src/rpg/types';
import { objectiveTarget } from '../src/systems/quests/wayfinding';
import { authoredMarker, clues, follow, grounds, inRange, placements, talkRange } from './campaign-wayfinding-fixture';

it.each([
  { story: k1Story, era: '1789', from: { x: 1221, z: -993 } },
  { story: k2Story, era: '1793-02', from: clues.get('clue.k2.orangerie')!.where },
] as const)('leads directly outdoors to the $era Orangerie servant', ({ story, era, from }) => {
  const giver = placements(story).find((p) => p.npc === 'diener' && p.era === era)!;
  const target = { x: giver.x!, z: giver.z!, room: giver.room ?? null, r: 2.5 };
  const world = grounds(era, true);
  expect(target.room, 'The servant stands on the loading route').toBeNull();
  const result = follow(world, from, target, talkRange(target));
  expect(result.reached && result.valid, result.trace).toBe(true);
}, 20_000);

it('places the Bodenbrett encounter and its candle together on the window side of the gallery', () => {
  const quest = (k2 as QuestFile).quests.find((q) => q.id === 'q.k2.bodenbrett')!;
  const candle = clues.get('clue.k2.soll')!.where;
  const [spawn] = quest.objectives[0]!.spawn!;
  const world = grounds('1793-02', true);
  // The picture gallery has its windows on the south face (the room catalogue).
  expect(candle.z).toBeGreaterThan(-1210);
  expect(spawn!.z).toBeGreaterThan(-1210);
  expect(candle.x).toBeGreaterThan(1210);
  expect(spawn!.x).toBeGreaterThan(1210);
  expect(Math.hypot(spawn!.x - candle.x, spawn!.z - candle.z)).toBeLessThan(12);
  for (const point of [spawn!, candle]) {
    expect(world.collider.footprintAt(point.x, point.z)).toBe(-1);
  }
  const result = follow(world, { x: 1212, z: -1117 }, { ...candle, room: null, r: 4 });
  expect(result.reached && result.valid, result.trace).toBe(true);
});

it('leads from Hanne to the quader before sending the player back to Soll', () => {
  const q = (k1 as QuestFile).quests.find((quest) => quest.id === 'q.k1.lohn')!;
  const clue = clues.get('clue.k1.zeichen')!;
  const target = objectiveTarget(q, q.objectives[0]!, {
    era: '1789', player: clue.where, npc: () => null, pickups: () => [],
    clue: (id) => id === clue.id ? { ...clue.where, r: clue.where.radius, eras: ['1789'] } : null,
  });
  expect(target).toMatchObject({ x: clue.where.x, z: clue.where.z, kind: 'clue' });
});

it('leads along the open terrace to Sultan’s mark', () => {
  const quest = (k1 as QuestFile).quests.find((q) => q.id === 'q.k1.hundenamen')!;
  const target = { ...quest.objectives.find((o) => o.id === 'sultan')!.place![0]!, room: null, r: PICKUP_REACH };
  const world = grounds('1789', true);
  const approach = { x: 1256, z: -1530 };
  const walked = follow(world, approach, target, inRange(target, PICKUP_REACH));
  expect(walked.reached && walked.valid, walked.trace).toBe(true);
  expect(world.collider.footprintEntry(approach.x, approach.z, target.x, target.z)).toBeNull();
});

it('leads to the Festsaal from south of the palace through a door', () => {
  const beat = k3Story.beats.find((beat) => beat.id === 'k3_3')! as Beat;
  const marker = authoredMarker(beat, 'k3.festsaal', 'k3');
  const world = grounds('1793-07', true);
  const walked = follow(world, { x: 1297, z: -1160 }, { ...marker, room: 'B01.2.og-festsaal' });
  expect(walked.reached && walked.valid, walked.trace).toBe(true);
  expect(walked.entranceLegs.length, walked.trace).toBeGreaterThan(0);
});

type Point = { x: number; z: number; room?: string; era?: Era };
type Placement = Point & { id: string; text?: string; type: 'spawn' | 'pickup' | 'giver' | 'clue' | 'lead' };

function authoredActions(node: unknown): Record<string, unknown>[] {
  if (Array.isArray(node)) return node.flatMap(authoredActions);
  if (!node || typeof node !== 'object') return [];
  const obj = node as Record<string, unknown>;
  return [...('do' in obj && typeof obj.do === 'string' ? [obj] : []), ...Object.values(obj).flatMap(authoredActions)];
}

function nearestExterior(world: ReturnType<typeof grounds>, point: Point) {
  for (let distance = 1; distance <= 64; distance++) {
    for (let i = 0; i < 16; i++) {
      const angle = i * Math.PI / 8;
      const x = point.x + distance * Math.cos(angle), z = point.z + distance * Math.sin(angle);
      const y = world.heightAt(x, z);
      if (world.spaceAt?.(x, z, y) === -1 && !world.collider.hits(x, z, PLAYER_RADIUS, y)) return { x, z, y };
    }
  }
  return null;
}

it('audits authored campaign placements against the shipped rooms and footprint collision', () => {
  const points: Placement[] = [];
  const questClues = new Set<string>();
  for (const [story, file] of [[tourStory, null], [k1Story, k1], [k2Story, k2], [k3Story, k3], [k4Story, k4]] as const) {
    const defaultEra = story.chapter === 'tour' ? 'today' : story.era as Era;
    const quests = (file as QuestFile | null)?.quests ?? [];
    const givers = new Set(quests.flatMap((quest) => 'npc' in quest.giver ? [quest.giver.npc] : []));
    for (const action of authoredActions(story)) {
      if (typeof action.x !== 'number' || typeof action.z !== 'number') continue;
      const point = { x: action.x, z: action.z, era: (action.era ?? defaultEra) as Era, room: action.room as string | undefined };
      if (action.do === 'npc' && action.op === 'spawn' && givers.has(String(action.npc))) {
        points.push({ ...point, id: `${story.chapter}.${action.npc}`, type: 'giver' });
      } else if (action.do === 'objective') {
        points.push({ ...point, id: String(action.id), type: 'lead', text: String(action.text) });
        if (Array.isArray(action.via)) {
          for (const [index, via] of (action.via as Point[]).entries()) {
            points.push({ ...via, era: via.era ?? point.era, id: `${action.id}.via[${index}]`, type: 'lead' });
          }
        }
      } else if (action.do === 'loot' || action.do === 'enemy') {
        points.push({ ...point, id: String(action.id ?? action.item ?? action.kind), type: action.do === 'loot' ? 'pickup' : 'spawn' });
      }
    }
    for (const quest of quests) for (const objective of quest.objectives) {
      const id = `${quest.id}.${objective.id}`;
      const era = (quest.era ?? defaultEra) as Era;
      for (const point of objective.spawn ?? []) points.push({ ...point, era: (point.era ?? era) as Era, id, type: 'spawn', text: objective.text_de });
      for (const point of objective.place ?? []) points.push({ ...point, era: (point.era ?? era) as Era, id, type: 'pickup', text: objective.text_de });
      if (objective.where) points.push({ ...objective.where, era: (objective.where.era ?? era) as Era, id, type: 'lead', text: objective.text_de });
      const clue = clues.get(objective.clue ?? '');
      if (clue && clue.where.anchor !== 'portable') {
        const { anchor, x, z } = clue.where;
        questClues.add(`${era}/${clue.id}`);
        points.push({ x, z, era, room: anchor?.match(/B\d+[a-z]?\.\d+\.[\w-]+$/)?.[0], id, type: 'clue', text: objective.text_de });
      }
    }
  }

  for (const clue of clues.values()) {
    const { anchor, era, x, z } = clue.where;
    if (anchor === 'portable') continue;
    const room = anchor?.match(/B\d+[a-z]?\.\d+\.[\w-]+$/)?.[0];
    for (const when of Array.isArray(era) ? era : [era]) {
      if (!questClues.has(`${when}/${clue.id}`)) {
        points.push({ x, z, era: when, room, id: clue.id, type: 'clue' });
      }
    }
  }

  const findings = new Set<string>();
  for (const era of new Set(points.map((point) => point.era!))) {
    const world = grounds(era, true);
    for (const point of points.filter((point) => point.era === era)) {
      const footprint = world.collider.footprintAt(point.x, point.z);
      const room = world.collider.enabled || point.room ? roomForGoal(world, point) : undefined;
      const label = `${era} ${point.type} ${point.id} (${point.x}, ${point.z})`;
      if (footprint < 0 && !room) {
        if (world.collider.hits(point.x, point.z, PLAYER_RADIUS)) findings.add(`${label}: overlaps a solid`);
        continue;
      }
      if (!room) {
        if (world.collider.enabled || world.collider.keep.has(footprint)) findings.add(`${label}: footprint without a room`);
        continue;
      }
      if (/vor den Galeriefenstern|durchs Fenster/i.test(point.text ?? '')) {
        findings.add(`${label}: outdoor instruction in ${room.roomId}`);
      }
      if (world.walkingPlan?.rooms.some((entry) => entry.index === room.index && entry.kind === 'passage')) continue;
      const exterior = nearestExterior(world, point);
      const door = exterior && world.routeTo?.(point.x, point.z, exterior.x, exterior.z, exterior.y, room.roomId);
      if (!door?.door) findings.add(`${label}: no exterior approach to ${room.roomId}`);
    }
  }
  // Follow-up approaches needing a hand check are kept with their coordinates in TASK-245.
  // Limit this list to existing findings so a newly misplaced objective still fails the audit.
  const followUp = [
    // TASK-245: these two landscape views describe the island and can trigger on approach.
    '1789 clue echo.k1.mannlich_menagerie (1935, 87): footprint without a room',
    '1789 clue clue.k1.insel (1935, 87): footprint without a room',
    // TASK-245: the spawning action uses a 9 m player-relative approach to the island anchor.
    '1789 spawn mahnbrief (1935, 87): footprint without a room',
    // TASK-245: the pact and stone sit on scenery. Check their viewing sides on the live models.

    '1796 clue q.k4.baumagazin.pacht (495, -845): overlaps a solid',
    '1796 clue q.k4.baumagazin.stein (496.5, -822): overlaps a solid',
    '1796 lead q.k4.baumagazin.pacht (495, -845): overlaps a solid',
    '1796 lead q.k4.baumagazin.stein (496.5, -822): overlaps a solid',
  ];
  expect([...findings].filter((finding) => !followUp.includes(finding)).sort()).toEqual([]);
});

it('approaches the vestibule opening from its outside face even when standing beside the wall', () => {
  const world = grounds('1793-07', true);
  const marker = world.roomAnchor!('B01.2.og-festsaal')!;
  const wrongFace: string[] = [];
  for (let x = 1246; x <= 1256; x += 0.5) for (let z = -1129; z <= -1118; z += 0.5) {
    const y = world.heightAt(x, z);
    if (world.spaceAt!(x, z, y) !== -1 || world.collider.hits(x, z, PLAYER_RADIUS, y)) continue;
    const leg = world.routeTo!(marker.x, marker.z, x, z, y, 'B01.2.og-festsaal');
    if (!leg?.entering) continue;
    const distance = Math.hypot(leg.x - x, leg.z - z);
    for (let offset = 0.2; offset < distance - 0.45; offset += 0.2) {
      const px = x + (leg.x - x) * offset / distance;
      const pz = z + (leg.z - z) * offset / distance;
      if (world.collider.hits(px, pz, 0.08, world.heightAt(px, pz))) {
        wrongFace.push(`${x},${z} → ${leg.x.toFixed(2)},${leg.z.toFixed(2)}`);
        break;
      }
    }
  }
  expect(wrongFace).toEqual([]);
});

it('takes the west-bank approach to the Rund count without crossing the moat', () => {
  const world = grounds('1789', true);
  const beat = k1Story.beats.find(({ id }) => id === 'k1_9')! as Beat;
  const marker = authoredMarker(beat, 'k1.zaehlen', 'k1');
  const clue = clues.get('clue.k1.amphitheater')!.where;
  expect(marker).toMatchObject({ x: clue.x, z: clue.z });
  const result = follow(world, { x: 1878, z: 87 }, { ...marker, room: null, r: 2.5 });
  expect(result.reached && result.valid, result.trace).toBe(true);
  expect(world.water.depthInside(marker.x, marker.z)).toBeLessThanOrEqual(0);
});
