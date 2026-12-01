import { expect, it } from 'vitest';
import fuehrung from '../content/routes/p-fuehrung.json';
import { buildRoute } from '../src/systems/walk/route';
import type { Route } from '../src/systems/walk/types';

/** The guide's walking speed on every tour leg (00-tour.story.json `walk` ops). */
const GUIDE_SPEED = 1.9;

/**
 * The legs the group really walks; t4 and t11 skip abzweig → einstieg and reh → damm behind a fade.
 * Round 14 (R14-1) baseline on main: t5 about 56 s, t9 58 s and t14 94 s without a word.
 */
const LEGS: [beat: string, from: string, to: string][] = [
  ['t3', 'parkplatz', 'abzweig'],
  ['t5', 'einstieg', 'felsen'],
  ['t7', 'felsen', 'wind'],
  ['t9', 'wind', 'reh'],
  ['t11', 'damm', 'weiher'],
  ['t14', 'weiher', 'quelle'],
];

function longestSilence(from: string, to: string): number {
  const rt = buildRoute(fuehrung as Route);
  const a = rt.stopS.get(from)!;
  const stop = rt.stops.find((s) => s.id === to)!;
  const marks = [a, ...(stop.remarks ?? []).map((r) => r.at), stop.s];
  let worst = 0;
  for (let i = 1; i < marks.length; i++) worst = Math.max(worst, (marks[i] - marks[i - 1]) / GUIDE_SPEED);
  return worst;
}

it.each(LEGS)('the %s walk (%s → %s) has no stretch of more than 25 s without a remark at the guide\'s pace (R14-1)', (_beat, from, to) => {
  expect(longestSilence(from, to)).toBeLessThanOrEqual(25);
});
