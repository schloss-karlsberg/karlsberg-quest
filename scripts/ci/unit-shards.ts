import { relative } from 'node:path';
import { BaseSequencer, type TestSpecification } from 'vitest/node';
import durations from './unit-file-ms.json' with { type: 'json' };

const FILE_OVERHEAD_MS = 200;
const recorded: Readonly<Record<string, number>> = durations;

function duration(file: string): number {
  return (recorded[file] ?? 100) + FILE_OVERHEAD_MS;
}

function longestFirst(a: string, b: string): number {
  return duration(b) - duration(a) || (a < b ? -1 : Number(a > b));
}

/** Take the longest remaining file and put it on the least loaded runner. */
export function balanceUnitFiles(files: readonly string[], count: number): string[][] {
  const shards = Array.from({ length: count }, () => ({ files: [] as string[], ms: 0 }));
  for (const file of [...files].sort(longestFirst)) {
    const shard = shards.reduce((lightest, next) => next.ms < lightest.ms ? next : lightest);
    shard.files.push(file);
    shard.ms += duration(file);
  }
  return shards.map((shard) => shard.files);
}

export default class UnitSequencer extends BaseSequencer {
  private path(spec: TestSpecification): string {
    return relative(this.ctx.config.root, spec.moduleId).replaceAll('\\', '/');
  }

  override async shard(files: TestSpecification[]): Promise<TestSpecification[]> {
    const { index, count } = this.ctx.config.shard!;
    const paths = new Set(balanceUnitFiles(files.map((file) => this.path(file)), count)[index - 1]);
    return files.filter((file) => paths.has(this.path(file)));
  }

  override async sort(files: TestSpecification[]): Promise<TestSpecification[]> {
    return [...files].sort((a, b) => longestFirst(this.path(a), this.path(b)));
  }
}
