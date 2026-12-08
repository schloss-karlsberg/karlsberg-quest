import { writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { performance } from 'node:perf_hooks';
import type { Reporter, TestModule, Vitest } from 'vitest/node';

export default class UnitTimings implements Reporter {
  private readonly start = performance.now();
  private vitest!: Vitest;

  onInit(vitest: Vitest): void {
    this.vitest = vitest;
  }

  onTestRunEnd(modules: readonly TestModule[]): void {
    const path = process.env.KQ_UNIT_TIMINGS;
    if (!path) throw new Error('Set KQ_UNIT_TIMINGS to the unit timings output path.');
    const { maxWorkers, shard } = this.vitest.config;
    const files = modules.map((module) => {
      const ms = module.diagnostic().duration;
      const cases = Array.from(module.children.allTests(), (test) => ({
        name: test.fullName,
        state: test.result().state,
        ms: test.diagnostic()?.duration ?? 0,
        timeoutMs: test.options.timeout ?? module.project.config.testTimeout,
      }));
      return { file: module.relativeModuleId, ms, cases };
    });
    writeFileSync(path, JSON.stringify({
      shard: shard?.index ?? 1,
      wallMs: Math.round(performance.now() - this.start),
      cores: availableParallelism(),
      maxWorkers,
      files,
    }));
  }
}
