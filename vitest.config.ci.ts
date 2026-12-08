import { defineConfig, mergeConfig } from 'vitest/config';
import base from './vite.config.ts';
import UnitSequencer from './scripts/ci/unit-shards.ts';

export default mergeConfig(base, defineConfig({
  test: { sequence: { sequencer: UnitSequencer } },
}));
