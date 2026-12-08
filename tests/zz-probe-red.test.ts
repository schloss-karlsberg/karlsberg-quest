import { expect, it } from 'vitest';

// Probe for PR #225: a red unit shard must turn Gates red. Never merged.
it('fails on purpose', () => {
  expect(1).toBe(2);
});
