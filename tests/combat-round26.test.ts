import { expect, it } from 'vitest';
import { markerRouteFights } from './combat-encounters';
import { MARKER_BOTS, PLAYTEST, markerAttempt } from './combat-marker-bots';

const mid = (values: number[]) => Number(values.sort((a, b) => a - b)[Math.floor(values.length / 2)]?.toFixed(1));
const fights = markerRouteFights().filter(({ enc, id }) =>
  ['strohmann', 'steinbrecher'].includes(enc.kind) || id === 'q.k4.karren.fresser');

it('audits both real bosses and the Taleingang control over fifteen seeds', () => {
  const rows = fights.flatMap(({ name, enc, build, balsam }) => [...MARKER_BOTS, PLAYTEST].map((bot) => {
    const attempts = Array.from({ length: 15 }, (_, index) => markerAttempt({ name, enc, balsam, ...build }, bot, index + 1));
    const cells = (key: 'phaseSeconds' | 'phaseDamage' | 'phaseStrikes') => [0, 1, 2]
      .map((phase) => mid(attempts.filter((a) => a.phaseSeconds[phase]! > 0).map((a) => a[key][phase]!)));
    return {
      fight: name, bot: bot.name, wins: attempts.filter((a) => a.won).length,
      timeByPhase: cells('phaseSeconds').join(' / '),
      damageByPhase: cells('phaseDamage').join(' / '),
      strikesByPhase: cells('phaseStrikes').join(' / '),
    };
  }));
  if (process.env.KQ_SIDE_QUEST_TABLE) console.table(rows);
  expect(rows).toHaveLength(12);
  const strohmann = rows.find((row) => row.fight === 'Strohmann' && row.bot === 'playtest')!;
  expect(Number(strohmann.strikesByPhase.split(' / ')[0])).toBeGreaterThanOrEqual(2);
}, 30_000);
