import { expect, it } from 'vitest';
import aufstieg from '../content/routes/p-aufstieg.json';
import fuehrung from '../content/routes/p-fuehrung.json';
import k2Story from '../content/story/02-kapitel-2.story.json';
import k4Story from '../content/story/04-kapitel-4.story.json';
import type { Era } from '../src/core/era';
import { PLAYER_RADIUS } from '../src/player/player';
import { whereOf } from '../src/systems/story/engine';
import type { StoryFile } from '../src/systems/story/types';
import { QuestRoute, questNavigation, RouteSearchBudget } from '../src/systems/quests/routeLead';
import { lineFree } from '../src/world/route';
import { authoredMarker, clues, follow, grounds, type Spot } from './campaign-wayfinding-fixture';

const k2 = k2Story as StoryFile;

const wool = clues.get('clue.k2.zaun')!.where;
const starts = [
  { start: wool, beat: 'k2_2', objective: 'k2.allee' },
  { start: { x: 1680, z: -400 }, beat: 'k2_2', objective: 'k2.allee' },
  { start: { x: 1628, z: -407 }, beat: 'k2_2', objective: 'k2.allee' },
  { start: { x: 1626, z: -408 }, beat: 'k2_2', objective: 'k2.allee' },
  { start: { x: 1628, z: -407 }, beat: 'k2_1', objective: 'k2.zaun' },
  { start: { x: 1626, z: -408 }, beat: 'k2_1', objective: 'k2.zaun' },
  { start: { x: 1611, z: -415 }, beat: 'k2_1', objective: 'k2.zaun' },
  { start: { x: 1651, z: -445 }, beat: 'k2_1', objective: 'k2.zaun' },
];

it.each(starts)('leads around the February Torhaus from $start toward $objective', ({ start, beat, objective }) => {
  const w = grounds('1793-02', false);
  const target = authoredMarker(k2.beats.find(({ id }) => id === beat)!, objective);
  const route = new QuestRoute();
  const budget = new RouteSearchBudget();
  const unsafe = new Set<string>();
  let now = 0;
  let p!: Spot & { y: number };
  const walk = follow(w, start, target, undefined, (player) => { p = player.position; }, undefined, {
    begin: () => { p = w.interiorContext.player.position; },
    lead: () => {
      budget.beginFrame(now);
      const lead = questNavigation(route, w, p, target, '1793-02', now, undefined, undefined, budget);
      now += 0.1;
      const collision = (x: number, z: number) => w.collider.hits(x, z, 0.1);
      if (!lineFree(p.x, p.z, lead.point.x, lead.point.z, collision, 0.1)) {
        unsafe.add(`${lead.kind}: ${p.x.toFixed(1)},${p.z.toFixed(1)} → ${lead.point.x.toFixed(1)},${lead.point.z.toFixed(1)}`);
      }
      return lead;
    },
  });
  expect([...unsafe].slice(0, 10), walk.trace).toEqual([]);
  expect(walk.reached && walk.valid, walk.trace).toBe(true);
}, 20000);

it('checks the painted frost trail against February solids', () => {
  const cue = k2.on!.find(({ id }) => id === 'k2-spur')!.do[0]!;
  if (cue.do !== 'cue' || typeof cue.data?.path !== 'string') throw new Error('Missing frost trail');
  const w = grounds('1793-02', false);
  const trail = cue.data.path.split(' ').map((point) => point.split(',').map(Number) as [number, number]);
  const solid = (x: number, z: number) => w.collider.hits(x, z, PLAYER_RADIUS);
  const crossed = trail.slice(1).flatMap(([x, z], i) => lineFree(...trail[i]!, x, z, solid, 0.1) ? [] : [[trail[i], [x, z]]]);
  expect(crossed).toEqual([]);
});

type Path = { id: string; era: Era; points: Spot[] };

function threatPaths(file: StoryFile): Path[] {
  return file.beats.flatMap((beat) =>
    (beat.on ?? []).flatMap((reaction) => reaction.do.flatMap((action) => {
      if (action.do !== 'threat' || (action.mode !== 'drive' && action.mode !== 'parforce') || !action.via?.length || !action.target) return [];
      // A drive begins where its trigger meets the player. A chase's named from point
      // is where the pack begins. Its player's first authored segment begins at the first via.
      const start = action.mode === 'drive' ? whereOf(reaction.when) : null;
      const era = action.mode === 'drive' ? 'today' : file.era;
      if (!era) throw new Error(`Missing route era in ${file.chapter}/${beat.id}`);
      return [{ id: beat.id, era, points: [...(start ? [start] : []), ...action.via, action.target] }];
    })));
}

const outdoorPaths: Path[] = [
  ...[fuehrung, aufstieg].map((route) => ({
    id: route.id, era: 'today' as const, points: route.points.map(([x, z]) => ({ x: x!, z: z! })),
  })),
  ...[k2, k4Story as StoryFile].flatMap(threatPaths),
];

it.each(outdoorPaths)('checks authored outdoor segments in $id ($era)', ({ era, points }) => {
  const w = grounds(era, false);
  const solid = (x: number, z: number) => w.collider.hits(x, z, PLAYER_RADIUS);
  const collisions = points.slice(1).flatMap(({ x, z }, i) => {
    const start = points[i]!;
    return lineFree(start.x, start.z, x, z, solid, 0.1) ? [] : [[start.x, start.z, x, z]];
  });
  expect(collisions).toEqual([]);
});
