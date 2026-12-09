/**
 * Recalibrate the shard planner's case times (scripts/ci/e2e-case-minutes.json) from hosted runs.
 *
 *   mkdir -p /tmp/e2e-runs && cd /tmp/e2e-runs
 *   gh run download <run id> -p 'e2e-timings-*'          # repeat for two or three full runs
 *   pnpm exec playwright test --list --reporter=json > /tmp/e2e-list.json   # with CI=1
 *   node scripts/ci/e2e-calibrate.ts --list /tmp/e2e-list.json $(find /tmp/e2e-runs -name 'report-*.json')
 *
 * Inputs are the per-shard Playwright reports (`e2e-timings-*`) or the merged case maps
 * (`e2e-case-timings-*`). A case keeps the slowest successful attempt across all inputs: hosted
 * runners differ by a third in speed, and a shard planned on the fast samples runs over its
 * budget on a slow runner. Lower weights require three samples at least 30% below the old time. Cases without a new sample keep their old time. `--list` drops cases
 * that no longer exist.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { listCases, type ListedFile } from '../dev/plan-e2e-shards.ts';
import { caseTimings } from './e2e-timings.ts';

const CASES_FILE = new URL('./e2e-case-minutes.json', import.meta.url);

type CaseMap = Record<string, number>;

/** The slowest sample of every case. */
export function slowestSamples(samples: readonly CaseMap[]): CaseMap {
  const out: CaseMap = {};
  for (const sample of samples) {
    for (const [name, minutes] of Object.entries(sample)) out[name] = Math.max(out[name] ?? 0, minutes);
  }
  return out;
}

/** Keep the slowest sample, with three substantially faster runs required to lower a weight. */
export function calibrate(old: CaseMap, samples: readonly CaseMap[], known?: ReadonlySet<string>): CaseMap {
  const merged = { ...old };
  for (const [name, minutes] of Object.entries(slowestSamples(samples))) {
    const previous = old[name];
    const confirmedFaster = previous !== undefined && minutes <= previous * 0.7 &&
      samples.filter((sample) => name in sample).length >= 3;
    merged[name] = previous === undefined || confirmedFaster ? minutes : Math.max(previous, minutes);
  }
  const names = Object.keys(merged).filter((name) => !known || known.has(name)).sort((a, b) => a.localeCompare(b, 'en'));
  return Object.fromEntries(names.map((name) => [name, merged[name]!]));
}

function readSample(file: string): CaseMap {
  const data = JSON.parse(readFileSync(file, 'utf8')) as { suites?: unknown[] } & CaseMap;
  return Array.isArray(data.suites) ? caseTimings(data as Parameters<typeof caseTimings>[0]) : data;
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const at = args.indexOf('--list');
  const listFile = at >= 0 ? args.splice(at, 2)[1] : undefined;
  if (!args.length) throw new Error('Pass the e2e-timings reports or e2e-case-timings maps to read.');
  const known = listFile
    ? new Set((JSON.parse(readFileSync(listFile, 'utf8')) as { suites: ListedFile[] }).suites
        .flatMap(listCases).filter(({ runnable }) => runnable).map(({ filter }) => filter))
    : undefined;
  const old = JSON.parse(readFileSync(CASES_FILE, 'utf8')) as CaseMap;
  const samples = args.map(readSample);
  const measured = slowestSamples(samples);
  const next = calibrate(old, samples, known);
  writeFileSync(CASES_FILE, JSON.stringify(next, null, 2) + '\n');
  const sum = (map: CaseMap) => Object.values(map).reduce((total, minutes) => total + minutes, 0);
  const added = Object.keys(next).filter((name) => !(name in old)).length;
  const dropped = Object.keys(old).filter((name) => !(name in next)).length;
  console.log(`${Object.keys(measured).length} cases measured in ${args.length} files; ${added} added, ${dropped} dropped.`);
  console.log(`Total ${sum(old).toFixed(1)} -> ${sum(next).toFixed(1)} runner-minutes of measured cases.`);
  if (known) {
    const missing = [...known].filter((name) => !(name in next));
    if (missing.length) console.log(`${missing.length} cases have no measurement yet (the planner uses the file estimate):\n  ${missing.join('\n  ')}`);
  }
}
