/** Summarize the full run at its result job, using Actions job times and merged Playwright timings. */
import { appendFileSync, existsSync, readFileSync } from 'node:fs';

type Job = { name: string; conclusion?: string | null; started_at: string | null; completed_at: string | null };
type Run = { created_at: string; run_started_at: string; run_attempt: number };
type SpecTime = { name: string; minutes: number };

const SHARD_WARNING_SECONDS = 9 * 60;

function seconds(start: string, end: string): number {
  return Math.round((Date.parse(end) - Date.parse(start)) / 1000);
}

function duration(total: number): string {
  return `${Math.floor(total / 60)}m ${String(total % 60).padStart(2, '0')}s`;
}

export function fullRunSummary(run: Run, jobs: Job[], specs: SpecTime[], now: string): { markdown: string; warning?: string } {
  const started = run.run_attempt > 1 ? run.run_started_at : run.created_at;
  const wall = seconds(started, now);
  const shards = jobs.flatMap(({ name, conclusion, started_at, completed_at }) => {
    if (!/^Playwright shard \d+$/.test(name) || conclusion === 'skipped' || !started_at || !completed_at) return [];
    return [{ name, elapsed: seconds(started_at, completed_at) }];
  }).sort((a, b) => b.elapsed - a.elapsed || a.name.localeCompare(b.name, 'en', { numeric: true }));
  const longest = shards[0];
  const slowestSpecs = [...specs].sort((a, b) => b.minutes - a.minutes || a.name.localeCompare(b.name, 'en')).slice(0, 5);
  const warning = longest && longest.elapsed > SHARD_WARNING_SECONDS
    ? `${longest.name} took ${duration(longest.elapsed)} (warning threshold: 9m 00s).`
    : undefined;
  return {
    markdown: [
      '#### Full-suite timing',
      '',
      `- Wall time through this summary (includes runner queues): **${duration(wall)}**`,
      longest
        ? `- Longest shard (runner start to finish): **${longest.name}, ${duration(longest.elapsed)}**`
        : '- No completed regular shard has job timings.',
      '',
      ...(slowestSpecs.length
        ? ['| Slowest specs | Test minutes across shards |', '| --- | ---: |',
            ...slowestSpecs.map(({ name, minutes }) => `| ${name} | ${minutes} |`), '']
        : ['No Playwright report was available.', '']),
      ...(warning ? [`> [!WARNING]\n> ${warning}`, ''] : []),
      '',
    ].join('\n'),
    warning,
  };
}

if (import.meta.main) {
  const [runFile, jobsFile, timingsFile, summaryFile] = process.argv.slice(2);
  const run = JSON.parse(readFileSync(runFile, 'utf8')) as Run;
  const pages = JSON.parse(readFileSync(jobsFile, 'utf8')) as { jobs: Job[] }[];
  const specs = existsSync(timingsFile)
    ? readFileSync(timingsFile, 'utf8').trim().split('\n').filter(Boolean).map((row) => {
        const [name, minutes] = row.split('\t');
        return { name, minutes: Number(minutes) };
      })
    : [];
  const { markdown, warning } = fullRunSummary(run, pages.flatMap(({ jobs }) => jobs), specs, new Date().toISOString());
  appendFileSync(summaryFile, markdown);
  if (warning) console.log(`::warning title=Full browser shard over nine minutes::${warning}`);
}
