import { describe, expect, it } from 'vitest';
import { describeShards, listCases, overBudget, planE2eShards, shardLimit, type ListedFile } from '../scripts/dev/plan-e2e-shards';
import { calibrate, slowestSamples } from '../scripts/ci/e2e-calibrate';
import { fullRunSummary } from '../scripts/ci/e2e-full-summary';
import { budgetErrors, notRun } from '../scripts/ci/e2e-timings';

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
    expect(shardLimit('pull_request', 'full')).toBe(18);
    expect(shardLimit('pull_request', 'selected')).toBe(10);
    expect(shardLimit('workflow_dispatch', 'selected')).toBe(10);
    expect(shardLimit('merge_group', 'full')).toBe(18);
    expect(shardLimit('push', 'full')).toBe(18);
  });

  it('warns when a planned shard leaves too little of its budget', () => {
    const shard = (n: number, minutes: number, quick = false) => ({ shard: n, tests: '', specs: '', quick, count: 1, minutes });
    expect(overBudget([shard(1, 1, true), shard(2, 26)])).toBeNull();
    expect(overBudget([shard(1, 1, true), shard(2, 30), shard(3, 20)])).toContain('Shard 2 (30 min)');
    expect(describeShards([shard(1, 33)])).toContain('[!WARNING]');
  });

  it('names the tests a shard never reached, but not tests that skip themselves', () => {
    const report = {
      errors: [{ message: 'Timed out waiting 2160s for the test suite to run' }],
      suites: [{ title: 'a.spec.ts', file: 'a.spec.ts', specs: [
        { title: 'ran', line: 1, tests: [{ status: 'expected', expectedStatus: 'passed', results: [{ status: 'passed', duration: 1 }] }] },
        { title: 'interrupted', line: 2, tests: [{ status: 'skipped', expectedStatus: 'passed', results: [{ status: 'skipped', duration: 0 }] }] },
        { title: 'not reached', line: 3, tests: [{ status: 'skipped', expectedStatus: 'passed', results: [] }] },
        { title: 'skips itself', line: 4, tests: [{ status: 'skipped', expectedStatus: 'skipped', results: [{ status: 'skipped', duration: 0 }] }] },
      ] }],
    };
    expect(notRun(report)).toEqual(['a.spec.ts › interrupted', 'a.spec.ts › not reached']);
    expect(budgetErrors(report)).toHaveLength(1);
    expect(budgetErrors({ errors: [{ message: 'Error: boom' }] })).toEqual([]);
  });

  it('recalibrates case times from the slowest sample and drops removed cases', () => {
    const measured = slowestSamples([{ a: 1, b: 2 }, { a: 1.5 }]);
    expect(measured).toEqual({ a: 1.5, b: 2 });
    expect(calibrate({ a: 0.5, c: 3, gone: 1 }, [measured], new Set(['a', 'b', 'c']))).toEqual({ a: 1.5, b: 2, c: 3 });
  });

  it('reduces an old case estimate only when all three runs are at least 30 percent faster', () => {
    const samples: Record<string, number>[] = [{ faster: 6, mixed: 7, missing: 4, slower: 9 }, { faster: 7, mixed: 7.1, missing: 5, slower: 11 },
      { faster: 6, mixed: 6, slower: 8, added: 2 }];
    expect(calibrate({ faster: 10, mixed: 10, missing: 10, slower: 10 }, samples))
      .toEqual({ faster: 7, mixed: 10, missing: 10, slower: 11, added: 2 });
  });

  it('sizes small runs to their work within the cap', () => {
    const files = [file('a', 'one', 'two'), file('b', 'one'), file('c', 'one')];
    const plan = (requested: string, maxShards?: number) =>
      planE2eShards(files, requested, { maxShards, minutes: { a: 8, b: 4, c: 5 } }).include;
    expect(plan('a')).toHaveLength(1);
    expect(plan('a b c')).toHaveLength(3);
    expect(plan('a b c', 2)).toHaveLength(2);
  });

  it('reserves setup headroom on full runs and keeps the selected-run sizing', () => {
    const files = [file('a', 'one', 'two'), file('b', 'one', 'two')];
    const options = { minutes: { a: 8, b: 8 } };
    expect(planE2eShards(files, '', options).include).toHaveLength(3);
    expect(planE2eShards(files, 'a b', options).include).toHaveLength(2);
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

describe('hosted full browser run summary', () => {
  const run = { created_at: '2026-12-01T10:00:00Z', run_started_at: '2026-12-01T10:00:15Z', run_attempt: 1 };
  const now = '2026-12-01T10:11:04Z';
  const job = (name: string, completed_at: string) => ({ name, started_at: '2026-12-01T10:01:00Z', completed_at });

  it('shows queue-inclusive wall time, the longest regular job and the five slowest specs', () => {
    const specs = [1, 4, 6, 2, 5, 3].map((minutes) => ({ name: `spec-${minutes}`, minutes }));
    const result = fullRunSummary(run, [
      job('Quick browser checks', '2026-12-01T10:10:30Z'),
      job('Playwright shard 2', '2026-12-01T10:10:01Z'),
      job('Playwright shard 3', '2026-12-01T10:09:10Z'),
      { ...job('Playwright shard 4', now), completed_at: null },
      { ...job('Playwright shard 5', now), conclusion: 'skipped' },
    ], specs, now);
    expect(result.markdown).toContain('**11m 04s**');
    expect(result.markdown).toContain('**Playwright shard 2, 9m 01s**');
    expect(result.markdown.match(/\| spec-\d \|/g)).toEqual([6, 5, 4, 3, 2].map((n) => `| spec-${n} |`));
    expect(result.warning).toContain('Playwright shard 2 took 9m 01s');
  });

  it('does not warn at exactly nine minutes and uses the attempt start for a rerun', () => {
    const result = fullRunSummary({ ...run, run_attempt: 2 }, [job('Playwright shard 2', '2026-12-01T10:10:00Z')], [], now);
    expect(result.markdown).toContain('**10m 49s**');
    expect(result.markdown).toContain('No Playwright report was available.');
    expect(result.warning).toBeUndefined();
  });
});
