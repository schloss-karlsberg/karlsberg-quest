import { appendFileSync, readFileSync } from 'node:fs';
import { CASE_MINUTES, DEFAULT_TEST_MINUTES, SPEC_MINUTES } from '../ci/e2e-minutes.ts';

type ListedTest = { expectedStatus: string; projectName?: string };
type ListedSuite = {
  title?: string;
  specs?: { title?: string; tests: ListedTest[] }[];
  suites?: ListedSuite[];
};

export type ListedFile = ListedSuite & { file: string };
export type ShardPlanOptions = {
  maxShards?: number;
  shardMinutes?: number;
  minutes?: Readonly<Record<string, number>>;
};
export type Shard = {
  shard: number;
  tests: string;
  specs: string;
  quick: boolean;
  count: number;
  minutes: number;
};

export const MAX_SHARDS = 19;
const SHARED_RUNNER_LIMIT = 10;
// Leave room in the eight-minute job target for setup and browser worker overhead.
export const TARGET_SHARD_MINUTES = 7;
/** A regular shard's Playwright budget (playwright.config.ts `globalTimeout`); keep both in step. */
export const SHARD_BUDGET_MINUTES = 36;
/** A plan above this share of the budget warns: hosted runners differ by up to a third in speed. */
export const BUDGET_SHARE = 0.75;
export const QUICK_SPEC = 'quick';
export const SLOW_SPEC = 'campaign';

/**
 * Every full suite can use 19 of the 20 hosted slots. A 14-job plan with the fresh
 * conservative weights placed 9.4 minutes of tests on a shard before setup.
 * With the earlier cap of 10 for pushes, nine shards carried about 33 minutes each and ran into
 * the 36-minute budget (runs 46500009387, 46501237645). The plan uses fewer when the heaviest case
 * sets the shard length (docs/e2e-ci-coverage.md). A second full run at the same time waits for
 * runners; it does not time out. Selected specs stay at 10, so two pull requests share the
 * 20-runner pool.
 */
export function shardLimit(_event?: string, mode?: string): number {
  return mode === 'selected' ? SHARED_RUNNER_LIMIT : MAX_SHARDS;
}

export function specName(file: string): string {
  return file.replace(/^e2e\//, '').replace(/\.spec\.ts$/, '');
}

export function listCases(file: ListedFile): { filter: string; runnable: boolean }[] {
  function walk(suite: ListedSuite, path: string[]): ReturnType<typeof listCases> {
    const own = (suite.specs ?? []).flatMap(({ title, tests }) => tests.map((test) => {
      const filter = [...path, title].join(' › ');
      // The hosted config has one unnamed project and Playwright's test-list is line-based.
      if (!title || /[\r\n]/.test(filter) || test.projectName) {
        throw new Error(`Cannot address test in the hosted test list: ${filter}`);
      }
      return { filter, runnable: test.expectedStatus !== 'skipped' };
    }));
    return own.concat((suite.suites ?? []).flatMap((child) => walk(child, child.title ? [...path, child.title] : path)));
  }
  const cases = walk(file, [file.file]);
  if (!cases.length || new Set(cases.map(({ filter }) => filter)).size !== cases.length) {
    throw new Error(`No tests or duplicate test paths in ${file.file}`);
  }
  return cases;
}

export function planE2eShards(files: ListedFile[], requested = '', options: ShardPlanOptions = {}): { include: Shard[] } {
  const byName = new Map(files.map((file) => [specName(file.file), file]));
  const names = [...new Set(requested.trim().split(/\s+/).filter(Boolean).map(specName))];
  const selected = names.length ? names.map((name) => {
    const file = byName.get(name);
    if (!file) throw new Error(`Unknown e2e spec ${JSON.stringify(name)}.`);
    return file;
  }) : files.filter((file) => specName(file.file) !== SLOW_SPEC);
  if (!selected.length) throw new Error('Playwright found no spec files.');
  if (selected.some((file) => specName(file.file) === SLOW_SPEC)) throw new Error('Run the uninterrupted campaign with campaign.yml.');

  const minutes = options.minutes ?? SPEC_MINUTES;
  const measuredCases = options.minutes ?? CASE_MINUTES;
  const cases = selected.flatMap((file) => {
    const tests = listCases(file);
    const count = tests.filter((test) => test.runnable).length;
    const spec = specName(file.file);
    return tests.map(({ filter, runnable }) => ({
      filter,
      spec,
      weight: runnable ? measuredCases[filter] ?? (minutes[spec] ?? count * DEFAULT_TEST_MINUTES) / count : 0,
    }));
  });
  const quick = cases.filter(({ spec }) => spec === QUICK_SPEC);
  const regular = cases.filter(({ spec }) => spec !== QUICK_SPEC);
  regular.sort((a, b) => b.weight - a.weight || a.filter.localeCompare(b.filter, 'en'));
  const total = regular.reduce((sum, test) => sum + test.weight, 0);
  const maxShards = Math.max(1, Math.floor(options.maxShards ?? MAX_SHARDS));
  if (quick.length && regular.length && maxShards === 1) throw new Error('A plan with the quick tier needs at least two shards.');
  const cap = maxShards - Number(quick.length > 0);
  const defaultTarget = names.length ? 8 : TARGET_SHARD_MINUTES;
  const target = Math.max(options.shardMinutes ?? defaultTarget, regular[0]?.weight ?? 0);
  const slots = Math.min(regular.length, cap, Math.max(1, Math.ceil(total / target)));
  const bins = Array.from({ length: slots }, () => ({ cases: [] as typeof cases, weight: 0 }));
  for (const test of regular) {
    const bin = bins.find((candidate) => !candidate.cases.length)
      ?? bins.reduce((lightest, candidate) => candidate.weight < lightest.weight ? candidate : lightest);
    bin.cases.push(test);
    bin.weight += test.weight;
  }
  if (quick.length) bins.unshift({ cases: quick, weight: quick.reduce((sum, test) => sum + test.weight, 0) });

  return {
    include: bins.map(({ cases, weight }, i) => ({
      shard: i + 1,
      tests: cases.map(({ filter }) => filter).join('\n'),
      specs: [...new Set(cases.map(({ spec }) => `${spec}.spec.ts`))].sort().join(' '),
      quick: cases[0]!.spec === QUICK_SPEC,
      count: cases.length,
      minutes: Math.round(weight * 10) / 10,
    })),
  };
}

/** A warning when a planned shard leaves too little of its time budget for a slow runner. */
export function overBudget(include: Shard[]): string | null {
  const limit = SHARD_BUDGET_MINUTES * BUDGET_SHARE;
  const heavy = include.filter((shard) => !shard.quick && shard.minutes > limit);
  if (!heavy.length) return null;
  return `Shard ${heavy.map((shard) => `${shard.shard} (${shard.minutes} min)`).join(', ')} is planned above ${limit} of its ${SHARD_BUDGET_MINUTES} minutes. `
    + 'A slow runner will not reach its last tests: add shards or split the heaviest cases.';
}

export function describeShards(include: Shard[]): string {
  const total = include.reduce((sum, shard) => sum + shard.minutes, 0);
  const longest = Math.max(0, ...include.map((shard) => shard.minutes));
  const warning = overBudget(include);
  return [
    `**${include.length} shards**, about ${Math.round(total)} runner-minutes of tests, longest shard about ${Math.round(longest)} min (estimates).`,
    '',
    ...(warning ? [`> [!WARNING]\n> ${warning}`, ''] : []),
    '| Shard | Est. min | Tests | Specs |',
    '| ---: | ---: | ---: | --- |',
    ...include.map((shard) => `| ${shard.quick ? 'Quick' : shard.shard} | ${shard.minutes} | ${shard.count} | ${shard.specs.split(' ').map(specName).join(' ')} |`),
    '',
  ].join('\n');
}

if (import.meta.main) {
  const report = JSON.parse(readFileSync(0, 'utf8')) as { suites: ListedFile[] };
  const matrix = planE2eShards(report.suites, process.env.KQ_E2E_SPECS, {
    maxShards: Number(process.env.KQ_E2E_MAX_SHARDS) || shardLimit(process.env.GITHUB_EVENT_NAME, process.env.MODE),
    shardMinutes: Number(process.env.KQ_E2E_SHARD_MINUTES) || undefined,
  });
  console.log(`matrix=${JSON.stringify(matrix)}`);
  const warning = overBudget(matrix.include);
  if (warning) console.error(`::warning title=E2e shard plan near its budget::${warning}`);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${describeShards(matrix.include)}\n`);
}
