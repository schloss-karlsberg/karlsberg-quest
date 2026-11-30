import { describe, expect, it } from 'vitest';
import { describeShards, listCases, planE2eShards, shardLimit, type ListedFile } from '../scripts/dev/plan-e2e-shards';

function file(name: string, ...titles: string[]): ListedFile {
  return { file: `${name}.spec.ts`, specs: titles.map((title) => ({ title, tests: [{ expectedStatus: 'passed' }] })) };
}

describe('hosted e2e shard plan', () => {
  it('plans every regular case once, and keeps the early check in its own job', () => {
    const files = [file('campaign', 'continuous'), file('quick', 'boot', 'touch'),
      file('a', 'long a', 'long b', 'long c'), file('b', 'short a', 'short b')];
    const { include } = planE2eShards(files, '', { maxShards: 4, minutes: { a: 15, b: 4, quick: 2 } });
    expect(include[0]).toMatchObject({ quick: true, specs: 'quick.spec.ts', minutes: 2, count: 2 });
    expect(include.slice(1).map((shard) => shard.minutes)).toEqual([7, 7, 5]);
    expect(include.flatMap((shard) => shard.tests.split('\n')).sort())
      .toEqual(files.slice(1).flatMap(listCases).map(({ filter }) => filter).sort());
  });

  it('uses individually measured times, then the file mean, then the default', () => {
    const files = [file('a', 'heavy', 'light'), file('b', 'new')];
    const { include } = planE2eShards(files, '', { maxShards: 2, minutes: { a: 4, 'a.spec.ts › heavy': 15 } });
    expect(include.map(({ minutes }) => minutes)).toEqual([15, 3.5]);
  });

  it('never exceeds the budget to add the quick tier', () => {
    const files = [file('quick', 'boot'), file('smoke', 'startup')];
    expect(() => planE2eShards(files, '', { maxShards: 1 })).toThrow('needs at least two shards');
    expect(planE2eShards(files, 'quick', { maxShards: 1 }).include).toHaveLength(1);
    expect(shardLimit('pull_request', 'full')).toBe(14);
    expect(shardLimit('pull_request', 'selected')).toBe(10);
    expect(shardLimit('workflow_dispatch', 'selected')).toBe(10);
    expect(shardLimit('merge_group', 'full')).toBe(10);
    expect(shardLimit('push', 'full')).toBe(10);
  });

  it('sizes small runs to their work within the cap', () => {
    const files = [file('a', 'one', 'two'), file('b', 'one'), file('c', 'one')];
    const plan = (requested: string, maxShards?: number) =>
      planE2eShards(files, requested, { maxShards, minutes: { a: 8, b: 4, c: 5 } }).include;
    expect(plan('a')).toHaveLength(1);
    expect(plan('a b c')).toHaveLength(3);
    expect(plan('a b c', 2)).toHaveLength(2);
  });

  it('lists nested and skipped cases by exact title and refuses ambiguous filters', () => {
    const nested = { file: 'a.spec.ts', suites: [{ title: 'phone', suites: [
      { title: 'small', specs: [
        { title: 'opens', tests: [{ expectedStatus: 'passed' }] },
        { title: 'skipped', tests: [{ expectedStatus: 'skipped' }] },
      ] },
    ] }] };
    expect(listCases(nested)).toEqual([
      { filter: 'a.spec.ts › phone › small › opens', runnable: true },
      { filter: 'a.spec.ts › phone › small › skipped', runnable: false },
    ]);
    expect(planE2eShards([nested]).include[0]).toMatchObject({ count: 2, minutes: 1.5 });
    expect(() => listCases(file('dup', 'same', 'same'))).toThrow('duplicate test paths');
  });

  it('handles exact, duplicate and invalid manual selections', () => {
    const files = [file('chapter-k2', 'walk'), file('chapter-k2-extra', 'other'), file('campaign', 'slow'), file('smoke', 'boot')];
    const { include } = planE2eShards(files, ' chapter-k2\tsmoke e2e/smoke.spec.ts ', { minutes: { 'chapter-k2': 6, smoke: 4 } });
    expect(include.map(({ specs }) => specs)).toEqual(['chapter-k2.spec.ts', 'smoke.spec.ts']);
    expect(() => planE2eShards(files, 'smoke chapter-k')).toThrow('Unknown e2e spec "chapter-k".');
    expect(() => planE2eShards(files, 'campaign')).toThrow('campaign.yml');
    expect(() => planE2eShards([])).toThrow('Playwright found no spec files');
    expect(describeShards(include)).toContain('| 2 | 4 | 1 | smoke |');
  });
});
