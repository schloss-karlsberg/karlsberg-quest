/**
 * Per-spec timings of a hosted Playwright shard (.github/workflows/e2e.yml).
 *
 *   node scripts/ci/e2e-timings.ts <playwright-report.json> <out.tsv>
 *
 * Writes one line per spec file to the TSV (spec, minutes, tests, failed, flaky, slowest test,
 * its minutes, titles of the flaky tests), and prints GitHub annotations: a warning for each test
 * that passed only on its retry. The workflow's last job joins the TSVs of all shards into the
 * "Spec timings" table, the source for scripts/ci/e2e-minutes.ts, and repeats the flaky tests.
 */
import { readFileSync, writeFileSync } from 'node:fs';

type Result = { duration: number; status: string };
type Test = { status: string; expectedStatus?: string; results: Result[] };
type Spec = { title: string; line: number; tests: Test[] };
type Suite = { title: string; file?: string; specs?: Spec[]; suites?: Suite[] };
type Report = { suites?: Suite[]; errors?: { message?: string }[] };

export type SpecTiming = {
  spec: string;
  minutes: number;
  tests: number;
  failed: number;
  flaky: string[];
  slowest: string;
  slowestMinutes: number;
};

const toMinutes = (ms: number) => Math.round(ms / 6000) / 10;

function walk(suite: Suite, visit: (spec: Spec, path: string[]) => void, path = [suite.file ?? suite.title]): void {
  for (const spec of suite.specs ?? []) visit(spec, [...path, spec.title]);
  for (const child of suite.suites ?? []) walk(child, visit, [...path, child.title]);
}

export function caseTimings(report: { suites?: Suite[] }): Record<string, number> {
  const cases: Record<string, number> = {};
  for (const file of report.suites ?? []) {
    walk(file, (spec, path) => {
      for (const test of spec.tests) {
        if (test.status === 'skipped') continue;
        // One attempt measures the case for future plans. Summed retries still count in specTimings.
        const last = test.results.at(-1);
        if (last?.status === 'passed') cases[path.join(' › ')] = toMinutes(last.duration);
      }
    });
  }
  return cases;
}

/**
 * Tests that were planned but never ran to an end: the shard reached its time budget
 * (playwright.config.ts `globalTimeout`) first. That is a planning failure, not a test failure.
 * A test that skips itself has expectedStatus `skipped` and does not count.
 */
export function notRun(report: Report): string[] {
  const names: string[] = [];
  for (const file of report.suites ?? []) {
    walk(file, (spec, path) => {
      for (const test of spec.tests) {
        if (test.expectedStatus === 'skipped') continue;
        if (test.results.every((result) => result.status === 'skipped' || result.status === 'interrupted')) names.push(path.join(' › '));
      }
    });
  }
  return names;
}

/** The report's run-level errors that say the shard ran out of time. */
export function budgetErrors(report: Report): string[] {
  return (report.errors ?? []).map((error) => error.message ?? '').filter((message) => /^Timed out waiting \d+s for the test suite/.test(message));
}

export function specTimings(report: { suites?: Suite[] }): SpecTiming[] {
  // A test-level shard can contribute more cases for a file that ran in another shard.
  const files = new Map<string, Suite[]>();
  for (const suite of report.suites ?? []) {
    const file = suite.file ?? suite.title;
    const group = files.get(file) ?? [];
    group.push(suite);
    files.set(file, group);
  }
  return [...files].map(([file, suites]) => {
    const timing: SpecTiming = {
      spec: file.replace(/^.*\//, '').replace(/\.spec\.ts$/, ''),
      minutes: 0, tests: 0, failed: 0, flaky: [], slowest: '', slowestMinutes: 0,
    };
    let total = 0;
    let slowest = 0;
    for (const suite of suites) walk(suite, (spec) => {
      for (const test of spec.tests) {
        if (test.status === 'skipped') continue;
        // Retries count: they are time the shard spent.
        const duration = test.results.reduce((sum, result) => sum + result.duration, 0);
        total += duration;
        timing.tests++;
        if (test.status === 'unexpected') timing.failed++;
        if (test.status === 'flaky') timing.flaky.push(spec.title);
        if (duration > slowest) {
          slowest = duration;
          timing.slowest = spec.title;
        }
      }
    });
    timing.minutes = toMinutes(total);
    timing.slowestMinutes = toMinutes(slowest);
    return timing;
  });
}

const cell = (text: string) => text.replace(/[\t\n|]/g, ' ').slice(0, 90);

export function toTsv(timings: SpecTiming[]): string {
  return timings
    .map((t) => [t.spec, t.minutes, t.tests, t.failed, t.flaky.length, cell(t.slowest), t.slowestMinutes, t.flaky.map(cell).join('; ')].join('\t'))
    .join('\n') + '\n';
}

if (import.meta.main) {
  const [reportFile, outFile, ...otherReports] = process.argv.slice(2);
  const reports = [reportFile, ...otherReports].map((file) => JSON.parse(readFileSync(file, 'utf8')) as Report);
  const suites = reports.flatMap((report) => report.suites ?? []);
  const timings = specTimings({ suites });
  writeFileSync(outFile, toTsv(timings));
  writeFileSync(`${outFile}.cases.json`, JSON.stringify(caseTimings({ suites }), null, 2) + '\n');
  // Tests a shard never reached, one per line, for the run summary ("Tests that did not run").
  const missed = notRun({ suites });
  writeFileSync(`${outFile}.not-run.txt`, missed.map((name) => `${name}\n`).join(''));
  const overBudget = reports.some((report) => budgetErrors(report).length);
  if (missed.length) {
    const reason = overBudget ? 'the shard reached its time budget first' : 'the run stopped before them';
    console.log(`::error title=Planning failure: ${missed.length} e2e tests did not run::${reason} (no test failed because of this). `
      + `Recalibrate the shard plan (scripts/ci/e2e-calibrate.ts) or add shards. Not run: ${missed.map(cell).join(' | ')}`);
  }
  for (const timing of timings) {
    console.log(`${timing.spec}: ${timing.minutes} min, ${timing.tests} tests`);
    for (const title of timing.flaky) {
      console.log(`::warning title=Flaky e2e test::${timing.spec}: "${cell(title)}" failed, then passed on its retry. Fix it or file a task.`);
    }
  }
}
